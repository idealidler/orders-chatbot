-- Monthly order & revenue trend view (1 row per month).
-- Business definition: total_revenue = SUM(order_total_amount) for Completed orders ONLY.
with orders as (

    select * from {{ ref('fct_orders') }}

)

select
    date_trunc('month', order_date)::date as order_month,
    cast(coalesce(sum(order_total_amount) filter (where is_completed_order), 0) as decimal(14, 2)) as total_revenue,
    cast(coalesce(sum(order_total_amount), 0) as decimal(14, 2)) as gross_revenue,
    count(*) as total_orders,
    count(*) filter (where order_status = 'Completed') as completed_orders,
    count(*) filter (where order_status = 'Cancelled') as cancelled_orders,
    count(*) filter (where order_status = 'Returned') as returned_orders,
    count(*) filter (where order_status = 'Processing') as processing_orders,
    cast(
        coalesce(sum(order_total_amount) filter (where is_completed_order), 0)
        / nullif(count(*) filter (where order_status = 'Completed'), 0)
        as decimal(12, 2)
    ) as average_order_value,
    cast(
        (count(*) filter (where order_status in ('Cancelled', 'Returned'))) * 100.0
        / nullif(count(*), 0)
        as decimal(6, 2)
    ) as cancel_return_rate_pct
from orders
group by 1
order by 1
