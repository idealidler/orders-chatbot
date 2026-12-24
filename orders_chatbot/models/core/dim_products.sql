{{ config(materialized='table') }}

select
    product_sk,
    product_id,
    product_name,
    category,
    list_price,
    unit_cost,
    supplier,
    is_active
from {{ ref('stg_products') }}
