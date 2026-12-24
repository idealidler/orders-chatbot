{{ config(materialized='table') }}

with order_items as (

    select * from {{ ref('fct_order_items') }}

),

orders as (

    select * from {{ ref('fct_orders') }}

),

products as (

    select * from {{ ref('dim_products') }}

),

customers as (

    select * from {{ ref('core_dim_customers') }}

)

select
    order_items.order_item_sk,
    order_items.item_id,
    products.product_name,
    products.category,
    order_items.unit_price as price,
    order_items.quantity,
    order_items.line_item_revenue,

    orders.order_id,
    orders.order_date,
    orders.order_status,
    orders.is_completed_order,

    customers.customer_id,
    customers.customer_name,
    customers.segment,
    customers.region,
    customers.signup_date,

    order_items.is_first_item_in_order

from order_items
left join orders on order_items.order_id = orders.order_id
left join products on order_items.product_id = products.product_id
left join customers on orders.customer_id = customers.customer_id
