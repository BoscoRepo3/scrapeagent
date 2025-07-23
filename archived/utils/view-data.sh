#!/bin/bash

echo "ScrapeAgent database view tool"            
echo "================================"

echo ""
echo "Basic statistics:"
docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "SELECT COUNT(*) as total_posts FROM artifacts;"

echo ""
echo "Author statistics:"
docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "SELECT author, COUNT(*) as post_count FROM artifacts WHERE author != 'Unknown author' GROUP BY author ORDER BY post_count DESC LIMIT 5;"

echo ""
echo "Extraction method statistics:"
docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "SELECT COALESCE(raw_data->>'extraction_method', 'basic') as method, COUNT(*) as count FROM artifacts GROUP BY raw_data->>'extraction_method';"

echo ""
echo "Most popular posts:"
docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "SELECT author, LEFT(content, 80) as content, raw_data->>'likes' as likes FROM artifacts WHERE raw_data->>'likes' IS NOT NULL AND raw_data->>'likes' != '' ORDER BY CAST(REPLACE(raw_data->>'likes', ',', '') AS INTEGER) DESC LIMIT 3;"

echo ""
echo "Latest posts:"
docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "SELECT id, author, LEFT(content, 60) as preview FROM artifacts ORDER BY id DESC LIMIT 5;"

echo ""
echo "================================"
echo "Finished! Use './view-data.sh' to view data anytime" 