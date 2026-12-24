{{ config(materialized='table') }}

with orders as (

    select * from {{ ref('stg_orders') }}

),

customers as (

    select customer_id, customer_sk from {{ ref('core_dim_customers') }}

),

order_totals as (

    select
        order_id,
        cast(sum(price * quantity) as decimal(12, 2)) as order_total_amount
    from {{ ref('stg_order_items') }}
    group by order_id

)

select
    -- Surrogate & foreign keys
    orders.order_sk,
    customers.customer_sk,
    -- Natural keys
    orders.order_id,
    orders.customer_id,
    -- Attributes & measures
    orders.order_date,
    orders.status as order_status,
    orders.status = 'Completed' as is_completed_order,
    cast(coalesce(order_totals.order_total_amount, 0) as decimal(12, 2)) as order_total_amount
from orders
left join customers on orders.customer_id = customers.customer_id
left join order_totals on orders.order_id = order_totals.order_id
