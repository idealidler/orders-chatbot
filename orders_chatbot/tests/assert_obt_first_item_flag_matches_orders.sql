-- Ensure exactly one row per order_id is flagged with is_first_item_in_order = true
-- and the total matches the distinct order count in stg_orders.
with per_order as (
    select
        order_id,
        sum(case when is_first_item_in_order then 1 else 0 end) as flag_count
    from {{ ref('obt_orders') }}
    group by order_id
),

bad_orders as (
    select order_id, flag_count
    from per_order
    where flag_count != 1
),

count_mismatch as (
    select
        'count_mismatch' as order_id,
        0 as flag_count
    where (select count(*) from per_order) != (select count(*) from {{ ref('stg_orders') }})
)

select * from bad_orders
union all
select * from count_mismatch
