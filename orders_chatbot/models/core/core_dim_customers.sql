{{ config(materialized='table', alias='dim_customers') }}

select
    customer_sk,
    customer_id,
    customer_name,
    segment,
    region,
    signup_date
from {{ ref('stg_customers') }}
