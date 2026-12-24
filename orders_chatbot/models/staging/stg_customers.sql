with source as (

    select distinct on (customer_id)
        customer_id,
        customer_name,
        segment,
        region,
        signup_date,
        source_updated_at
    from {{ source('raw', 'customers') }}
    order by customer_id, source_updated_at desc, _raw_id desc

),

renamed as (

    select
        {{ dbt_utils.generate_surrogate_key(['customer_id']) }} as customer_sk,
        customer_id,
        customer_name,
        segment,
        region,
        cast(signup_date as date) as signup_date
    from source

)

select * from renamed
