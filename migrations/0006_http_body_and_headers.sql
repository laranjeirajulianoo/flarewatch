-- Optional HTTP response body keyword match and custom request headers
ALTER TABLE monitors ADD COLUMN expected_body TEXT;
ALTER TABLE monitors ADD COLUMN request_headers TEXT;
