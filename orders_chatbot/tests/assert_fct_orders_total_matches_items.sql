-- Ensure core.fct_orders.order_total_amount reconciles exactly with
-- SUM(core.fct_order_items.line_item_revenue) for every order.
with item_totals as (
    select
        order_id,
        cast(sum(line_item_revenue) as decimal(12, 2)) as items_total
    from {{ ref('fct_order_items') }}
    group by order_id
)

select
    o.order_id,
    o.order_total_amount,
    coalesce(i.items_total, 0) as items_total
from {{ ref('fct_orders') }} o
left join item_totals i on o.order_id = i.order_id
where o.order_total_amount != coalesce(i.items_total, 0)
