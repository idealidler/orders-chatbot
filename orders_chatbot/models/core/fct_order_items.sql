{{ config(materialized='table') }}

with order_items as (

    select * from {{ ref('stg_order_items') }}

),

orders as (

    select
        order_id,
        order_sk,
        customer_id,
        customer_sk,
        order_date,
        order_status
    from {{ ref('fct_orders') }}

),

products as (

    select product_id, product_sk from {{ ref('dim_products') }}

),

numbered as (

    select
        order_items.order_item_sk,
        orders.order_sk,
        orders.customer_sk,
        products.product_sk,

        order_items.order_id,
        orders.customer_id,
        order_items.product_id,
        row_number() over (
            partition by order_items.order_id
            order by order_items.item_id
        ) as order_line_number,

        orders.order_date,
        orders.order_status,
        order_items.price as unit_price,
        order_items.quantity,
        cast(order_items.price * order_items.quantity as decimal(12, 2)) as line_item_revenue
    from order_items
    left join orders on order_items.order_id = orders.order_id
    left join products on order_items.product_id = products.product_id

)

select
    -- Surrogate & foreign keys
    order_item_sk,
    order_sk,
    customer_sk,
    product_sk,
    -- Natural / composite keys
    order_id,
    customer_id,
    product_id,
    order_line_number,
    -- Attributes & measures
    order_date,
    order_status,
    unit_price,
    quantity,
    line_item_revenue
from numbered
