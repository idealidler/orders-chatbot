-- Category-level revenue & unit metrics view.
-- Business definition: total_revenue = Completed line items only.
with items as (

    select * from {{ ref('fct_order_items') }}

),

products as (

    select product_id, category from {{ ref('dim_products') }}

),

by_category as (

    select
        p.category,
        cast(coalesce(sum(i.line_item_revenue) filter (where i.order_status = 'Completed'), 0) as decimal(14, 2)) as total_revenue,
        cast(coalesce(sum(i.line_item_revenue), 0) as decimal(14, 2)) as gross_revenue,
        count(distinct i.order_id) filter (where i.order_status = 'Completed') as completed_orders,
        coalesce(sum(i.quantity) filter (where i.order_status = 'Completed'), 0) as units_sold
    from items i
    left join products p on i.product_id = p.product_id
    group by 1

)

select
    category,
    total_revenue,
    gross_revenue,
    completed_orders,
    units_sold,
    cast(
        total_revenue * 100.0 / nullif(sum(total_revenue) over (), 0)
        as decimal(6, 2)
    ) as revenue_share_pct
from by_category
order by total_revenue desc
