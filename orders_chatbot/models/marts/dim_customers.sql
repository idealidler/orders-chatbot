{{ config(materialized='table') }}

with customers as (

    select * from {{ ref('core_dim_customers') }}

),

orders as (

    select * from {{ ref('fct_orders') }}

),

order_revenue as (

    select
        order_id,
        cast(sum(line_item_revenue) as decimal(12, 2)) as order_revenue
    from {{ ref('fct_order_items') }}
    group by order_id

),

customer_orders as (

    select
        orders.customer_id,
        count(*) as total_orders,
        count(*) filter (where orders.order_status = 'Completed') as completed_orders,
        count(*) filter (where orders.order_status = 'Cancelled') as cancelled_orders,
        count(*) filter (where orders.order_status = 'Returned') as returned_orders,
        count(*) filter (where orders.order_status = 'Processing') as processing_orders,
        min(orders.order_date) as first_order_date,
        max(orders.order_date) as last_order_date,
        cast(coalesce(sum(order_revenue.order_revenue), 0) as decimal(14, 2)) as gross_revenue,
        cast(
            coalesce(
                sum(order_revenue.order_revenue) filter (where orders.order_status = 'Completed'),
                0
            ) as decimal(14, 2)
        ) as completed_revenue
    from orders
    left join order_revenue on orders.order_id = order_revenue.order_id
    group by orders.customer_id

),

final as (

    select
        customers.customer_sk,
        customers.customer_id,
        customers.customer_name,
        customers.segment,
        customers.region,
        customers.signup_date,
        coalesce(customer_orders.total_orders, 0) as total_orders,
        coalesce(customer_orders.completed_orders, 0) as completed_orders,
        coalesce(customer_orders.cancelled_orders, 0) as cancelled_orders,
        coalesce(customer_orders.returned_orders, 0) as returned_orders,
        coalesce(customer_orders.processing_orders, 0) as processing_orders,
        coalesce(customer_orders.total_orders, 0) > 0 as has_placed_order,
        customer_orders.first_order_date,
        customer_orders.last_order_date,
        cast(coalesce(customer_orders.gross_revenue, 0) as decimal(14, 2)) as gross_revenue,
        cast(coalesce(customer_orders.completed_revenue, 0) as decimal(14, 2)) as completed_revenue
    from customers
    left join customer_orders on customers.customer_id = customer_orders.customer_id

)

select * from final
