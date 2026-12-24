{{ config(materialized='table') }}

with orders as (

    select * from {{ ref('stg_orders') }}

),

customers as (

    select customer_id, customer_sk from {{ ref('core_dim_customers') }}

)

select
    orders.order_sk,
    orders.order_id,
    customers.customer_sk,
    orders.customer_id,
    orders.order_date,
    orders.status as order_status,
    orders.status = 'Completed' as is_completed_order
from orders
left join customers on orders.customer_id = customers.customer_id
