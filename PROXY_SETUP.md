# Proxy Setup Guide

## Why Use a Proxy?

LinkedIn actively blocks cloud server IPs (AWS, Railway, Google Cloud, etc.) to prevent automated scraping. Using a residential proxy helps bypass these restrictions by masking your server's IP address.

## Configuration

### 1. Update Environment Variables

Add these to your `.env` file or Railway environment variables:

```env
# Proxy Configuration
PROXY_ENABLED=true
PROXY_SERVER=http://your-proxy-server:port
PROXY_USERNAME=your_proxy_username
PROXY_PASSWORD=your_proxy_password
```

### 2. Proxy Server Format

- **HTTP Proxy**: `http://proxy-server.com:8080`
- **HTTPS Proxy**: `https://proxy-server.com:8080`
- **SOCKS5 Proxy**: `socks5://proxy-server.com:1080`

### 3. Railway Configuration

In your Railway project dashboard:
1. Go to Settings → Environment Variables
2. Add the proxy configuration variables
3. Redeploy your application

## Recommended Proxy Providers

### Residential Proxies (Recommended)
- **Bright Data** (formerly Luminati) - Industry leader
- **Oxylabs** - High-quality residential IPs
- **SmartProxy** - Good balance of price/quality
- **NetNut** - Fast residential proxies

### Datacenter Proxies (Cheaper, less reliable)
- **ProxyMesh** - Simple HTTP proxies
- **Storm Proxies** - Budget option
- **MyPrivateProxy** - Dedicated proxies

## Testing

To test if your proxy is working:

1. Enable proxy in your environment variables
2. Run the LinkedIn scraper locally with proxy enabled
3. Check the logs for proxy connection messages:
   ```
   🌐 Using proxy: http://your-proxy-server:port
   🔑 Proxy authentication configured
   ```

## Troubleshooting

### Common Issues:
- **Connection timeout**: Check proxy server URL and port
- **Authentication failed**: Verify username/password
- **Still getting blocked**: Try a different residential proxy provider

### Debug Mode:
Set `BROWSER_HEADLESS=false` locally to see the browser in action and verify proxy is working.

## Cost Considerations

- Residential proxies typically cost $5-50/month depending on usage
- Consider the cost vs. value of reliable LinkedIn scraping
- Start with a trial to test compatibility

## Security Notes

- Never commit proxy credentials to Git
- Use environment variables for all sensitive information
- Rotate proxy credentials regularly
- Monitor usage to avoid exceeding limits 