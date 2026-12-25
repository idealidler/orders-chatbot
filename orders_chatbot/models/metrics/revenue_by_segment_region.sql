-- Segment x Region revenue, order, and customer metrics for dashboard slicing.
-- Business definition: total_revenue = SUM(order_total_amount) for Completed orders ONLY.
with customers as (

    select * from {{ ref('core_dim_customers') }}

),

orders as (

    select * from {{ ref('fct_orders') }}

),

customer_counts as (

    select
        segment,
        region,
        count(*) as total_customers
    from customers
    group by 1, 2

),

order_metrics as (

    select
        c.segment,
        c.region,
        cast(coalesce(sum(o.order_total_amount) filter (where o.is_completed_order), 0) as decimal(14, 2)) as total_revenue,
        cast(coalesce(sum(o.order_total_amount), 0) as decimal(14, 2)) as gross_revenue,
        count(*) as total_orders,
        count(*) filter (where o.order_status = 'Completed') as completed_orders,
        count(distinct o.customer_id) as active_customers
    from orders o
    left join customers c on o.customer_id = c.customer_id
    group by 1, 2

)

select
    cc.segment,
    cc.region,
    coalesce(om.total_revenue, 0) as total_revenue,
    coalesce(om.gross_revenue, 0) as gross_revenue,
    coalesce(om.total_orders, 0) as total_orders,
    coalesce(om.completed_orders, 0) as completed_orders,
    cast(
        coalesce(om.total_revenue, 0) / nullif(coalesce(om.completed_orders, 0), 0)
        as decimal(12, 2)
    ) as average_order_value,
    cc.total_customers,
    coalesce(om.active_customers, 0) as active_customers
from customer_counts cc
left join order_metrics om
    on cc.segment = om.segment
   and cc.region = om.region
order by total_revenue desc
