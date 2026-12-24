with source as (

    select distinct on (item_id)
        item_id,
        order_id,
        product_name,
        category,
        price,
        quantity,
        source_updated_at
    from {{ source('raw', 'order_items') }}
    order by item_id, source_updated_at desc, _raw_id desc

),

renamed as (

    select
        {{ dbt_utils.generate_surrogate_key(['item_id']) }} as order_item_sk,
        item_id,
        order_id,
        product_name,
        category,
        cast(price as decimal(10, 2)) as price,
        cast(quantity as integer) as quantity
    from source

)

select * from renamed
