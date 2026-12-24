-- Ensure exactly one row per order_id has order_line_number = 1
-- and the total matches the distinct order count in stg_orders.
with per_order as (
    select
        order_id,
        sum(case when order_line_number = 1 then 1 else 0 end) as flag_count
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
