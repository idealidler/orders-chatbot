with source as (

    select distinct on (order_id)
        order_id,
        customer_id,
        order_date,
        status,
        source_updated_at
    from {{ source('raw', 'orders') }}
    order by order_id, source_updated_at desc, _raw_id desc

),

renamed as (

    select
        {{ dbt_utils.generate_surrogate_key(['order_id']) }} as order_sk,
        order_id,
        customer_id,
        cast(order_date as date) as order_date,
        status
    from source

)

select * from renamed
