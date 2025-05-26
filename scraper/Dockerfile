FROM node:18

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm install

# Install laywright
RUN npx playwright install --with-deps chromium

# Install PostgreSQL client
RUN apt-get update && apt-get install -y postgresql-client

# 复制源代码  
COPY . .

# Add execution permission
RUN chmod +x start.sh

# 设置入口点
CMD ["./start.sh"] 