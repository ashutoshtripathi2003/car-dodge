-- KPL 2027: jersey sizes up to 5XL.
alter type public.tshirt_size add value if not exists '4XL' after '3XL';
alter type public.tshirt_size add value if not exists '5XL' after '4XL';
