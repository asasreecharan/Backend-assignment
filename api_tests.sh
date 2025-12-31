# 1. Create a Project
curl -X POST http://localhost:3000/projects \
     -H "Content-Type: application/json" \
     -d '{"id": "p1", "data": {"price": 100, "status": "draft"}}'

# 2. Update Project (Price change)
curl -X PATCH http://localhost:3000/projects/p1 \
     -H "Content-Type: application/json" \
     -d '{"price": 120}'

# 3. Update Project (Status change)
curl -X PATCH http://localhost:3000/projects/p1 \
     -H "Content-Type: application/json" \
     -d '{"status": "approved", "owner": "admin"}'

# 4. Get Full History
curl http://localhost:3000/projects/p1/history

# 5. Get State at a specific timestamp (Replace TIMESTAMP with one from the history response)
# curl "http://localhost:3000/projects/p1/state?timestamp=2023-10-27T10:00:00.000Z"