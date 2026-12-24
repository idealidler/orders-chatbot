{% macro generate_int_sk(field_list) -%}
    ('x' || substr({{ dbt_utils.generate_surrogate_key(field_list) }}, 1, 15))::bit(60)::bigint
{%- endmacro %}
