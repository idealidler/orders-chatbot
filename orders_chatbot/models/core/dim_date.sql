{{ config(materialized='table') }}

with spine as (

    select generate_series(
        date '2023-01-01',
        date '2028-12-31',
        interval '1 day'
    )::date as date_day

)

select
    date_day,
    extract(year from date_day)::integer as year,
    extract(quarter from date_day)::integer as quarter,
    extract(month from date_day)::integer as month,
    to_char(date_day, 'FMMonth') as month_name,
    date_trunc('week', date_day)::date as week_start_date,
    extract(isodow from date_day)::integer as day_of_week,
    to_char(date_day, 'FMDay') as day_name,
    extract(isodow from date_day) in (6, 7) as is_weekend
from spine
