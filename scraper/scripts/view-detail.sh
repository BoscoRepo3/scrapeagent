#!/bin/bash

echo "ScrapeAgent detail view tool"
echo "================================"

if [ "$1" ]; then
    # If a parameter is provided, display the detailed content of the ID
    ID=$1
else
    # Display the latest record list for the user to choose
    echo "Latest record list:"
    docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "SELECT id, author, LEFT(content, 80) as preview FROM artifacts ORDER BY id DESC LIMIT 10;"
    
    echo ""
    echo "Please enter the record ID you want to view (or press Enter to view the latest record):"
    read ID
    
    # If no input, default to view the latest record
    if [ -z "$ID" ]; then
        ID=$(docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -t -c "SELECT MAX(id) FROM artifacts;")
        ID=$(echo $ID | tr -d ' ')
    fi
fi

echo ""
echo "Record ID: $ID detailed content:"
echo "================================"

# Basic information
echo "Basic information:"
docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "SELECT id, source, author, posted_at, status FROM artifacts WHERE id = $ID;"

echo ""
echo "Full content:"
docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "SELECT content FROM artifacts WHERE id = $ID;"

echo ""
echo "Interaction data (if any):"
docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "SELECT 
    raw_data->>'likes' as likes, 
    raw_data->>'comments' as comments, 
    raw_data->>'shares' as shares,
    raw_data->>'extraction_method' as method
FROM artifacts WHERE id = $ID;"

echo ""
echo "Media files (if any):"
docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "SELECT 
    raw_data->>'images' as images,
    raw_data->>'videos' as videos
FROM artifacts WHERE id = $ID;"

echo ""
echo "Link information (if any):"
docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "SELECT 
    raw_data->>'link' as external_link,
    raw_data->>'link_title' as link_title,
    raw_data->>'hashtags' as hashtags
FROM artifacts WHERE id = $ID;"

echo ""
echo "================================"
echo "Usage:"
echo "  ./view-detail.sh        - Interactive selection"
echo "  ./view-detail.sh 70     - Directly view the record with ID=70" 