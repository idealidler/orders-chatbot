-- Ensure obt_orders and dim_customers agree on gross and completed revenue
-- and distinct order counts.
with obt_totals as (
    select
        count(distinct order_id) as total_orders,
        sum(line_item_revenue) as gross_revenue,
        sum(case when is_completed_order then line_item_revenue else 0 end) as completed_revenue
    from {{ ref('obt_orders') }}
),

customer_totals as (
    select
        sum(total_orders) as total_orders,
        sum(gross_revenue) as gross_revenue,
        sum(completed_revenue) as completed_revenue
    from {{ ref('dim_customers') }}
)

select
    obt_totals.total_orders as obt_orders,
    customer_totals.total_orders as customer_orders,
    obt_totals.gross_revenue as obt_gross_revenue,
    customer_totals.gross_revenue as customer_gross_revenue,
    obt_totals.completed_revenue as obt_completed_revenue,
    customer_totals.completed_revenue as customer_completed_revenue
from obt_totals
cross join customer_totals
where obt_totals.total_orders != customer_totals.total_orders
   or obt_totals.gross_revenue != customer_totals.gross_revenue
   or obt_totals.completed_revenue != customer_totals.completed_revenue
