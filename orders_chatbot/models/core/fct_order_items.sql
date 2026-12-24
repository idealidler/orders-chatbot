{{ config(materialized='table') }}

with order_items as (

    select * from {{ ref('stg_order_items') }}

),

orders as (

    select order_id, order_sk, customer_id, customer_sk, order_date from {{ ref('fct_orders') }}

),

products as (

    select product_id, product_sk from {{ ref('dim_products') }}

)

select
    order_items.order_item_sk,
    order_items.item_id,
    orders.order_sk,
    order_items.order_id,
    orders.customer_sk,
    orders.customer_id,
    products.product_sk,
    order_items.product_id,
    orders.order_date,
    order_items.price as unit_price,
    order_items.quantity,
    cast(order_items.price * order_items.quantity as decimal(12, 2)) as line_item_revenue,
    row_number() over (
        partition by order_items.order_id
        order by order_items.item_id
    ) = 1 as is_first_item_in_order
from order_items
left join orders on order_items.order_id = orders.order_id
left join products on order_items.product_id = products.product_id
