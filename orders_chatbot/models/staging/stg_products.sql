with source as (

    select distinct on (product_id)
        product_id,
        product_name,
        category,
        list_price,
        unit_cost,
        supplier,
        is_active,
        source_updated_at
    from {{ source('raw', 'products') }}
    order by product_id, source_updated_at desc, _raw_id desc

),

renamed as (

    select
        {{ dbt_utils.generate_surrogate_key(['product_id']) }} as product_sk,
        product_id,
        product_name,
        category,
        cast(list_price as decimal(10, 2)) as list_price,
        cast(unit_cost as decimal(10, 2)) as unit_cost,
        supplier,
        cast(is_active as boolean) as is_active
    from source

)

select * from renamed
