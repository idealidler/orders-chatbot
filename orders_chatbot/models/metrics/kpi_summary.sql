-- Official single-row executive KPI summary for dashboards.
-- Business definition: total_revenue = SUM(order_total_amount) for Completed orders ONLY.
with orders as (

    select * from {{ ref('fct_orders') }}

),

items as (

    select * from {{ ref('fct_order_items') }}

),

customers as (

    select * from {{ ref('core_dim_customers') }}

),

order_kpis as (

    select
        cast(coalesce(sum(order_total_amount) filter (where is_completed_order), 0) as decimal(14, 2)) as total_revenue,
        cast(coalesce(sum(order_total_amount), 0) as decimal(14, 2)) as gross_revenue,
        cast(coalesce(sum(order_total_amount) filter (where order_status = 'Returned'), 0) as decimal(14, 2)) as returned_revenue,
        cast(coalesce(sum(order_total_amount) filter (where order_status = 'Cancelled'), 0) as decimal(14, 2)) as cancelled_revenue,
        count(*) as total_orders,
        count(*) filter (where order_status = 'Completed') as completed_orders,
        count(*) filter (where order_status = 'Cancelled') as cancelled_orders,
        count(*) filter (where order_status = 'Returned') as returned_orders,
        count(*) filter (where order_status = 'Processing') as processing_orders,
        count(distinct customer_id) as active_customers,
        min(order_date) as min_order_date,
        max(order_date) as max_order_date
    from orders

),

item_kpis as (

    select
        coalesce(sum(quantity) filter (where order_status = 'Completed'), 0) as units_sold
    from items

),

customer_kpis as (

    select
        count(*) as total_customers
    from customers

)

select
    o.total_revenue,
    o.gross_revenue,
    o.returned_revenue,
    o.cancelled_revenue,
    o.total_orders,
    o.completed_orders,
    o.cancelled_orders,
    o.returned_orders,
    o.processing_orders,
    cast(
        o.total_revenue / nullif(o.completed_orders, 0)
        as decimal(12, 2)
    ) as average_order_value,
    cast(
        (o.cancelled_orders + o.returned_orders) * 100.0 / nullif(o.total_orders, 0)
        as decimal(6, 2)
    ) as cancel_return_rate_pct,
    i.units_sold,
    c.total_customers,
    o.active_customers,
    c.total_customers - o.active_customers as zero_order_customers,
    o.min_order_date,
    o.max_order_date
from order_kpis o
cross join item_kpis i
cross join customer_kpis c
