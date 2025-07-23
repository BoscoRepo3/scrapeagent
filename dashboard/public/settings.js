// Settings page JavaScript logic

// Initialize when page loads
document.addEventListener('DOMContentLoaded', function() {
    loadCurrentConfig();
    setupFormHandlers();
});

// Setup form handlers
function setupFormHandlers() {
    // LinkedIn configuration form
    document.getElementById('linkedinForm').addEventListener('submit', async function(e) {
        e.preventDefault();
        await saveLinkedInConfig();
    });
}

// Load current configuration
async function loadCurrentConfig() {
    try {
        const response = await fetch('/api/settings');
        if (response.ok) {
            const config = await response.json();
            
            // Fill LinkedIn configuration
            if (config.linkedin) {
                document.getElementById('linkedin-username').value = config.linkedin.username || '';
                document.getElementById('linkedin-password').value = config.linkedin.password || '';
                updateStatus('linkedin-status', config.linkedin.status || 'warning', config.linkedin.statusText || 'Not tested');
            }
        }
    } catch (error) {
        console.error('Failed to load configuration:', error);
        showNotification('Failed to load configuration', 'error');
    }
}

// Save LinkedIn configuration
async function saveLinkedInConfig() {
    const form = document.getElementById('linkedinForm');
    const formData = new FormData(form);
    
    const config = {
        username: formData.get('username'),
        password: formData.get('password')
    };

    if (!config.username || !config.password) {
        showNotification('Please fill in both username and password', 'error');
        return;
    }

    try {
        setLoading('linkedinForm', true);
        
        const response = await fetch('/api/settings/linkedin', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(config)
        });

        const result = await response.json();

        if (response.ok) {
            showNotification('LinkedIn configuration saved successfully', 'success');
            updateStatus('linkedin-status', 'success', 'Configuration saved');
        } else {
            throw new Error(result.error || 'Save failed');
        }
    } catch (error) {
        console.error('Failed to save LinkedIn configuration:', error);
        showNotification('Failed to save LinkedIn configuration: ' + error.message, 'error');
        updateStatus('linkedin-status', 'error', 'Save failed');
    } finally {
        setLoading('linkedinForm', false);
    }
}

// Test LinkedIn connection
async function testLinkedInConnection() {
    const username = document.getElementById('linkedin-username').value;
    const password = document.getElementById('linkedin-password').value;

    if (!username || !password) {
        showNotification('Please fill in LinkedIn credentials first', 'error');
        return;
    }

    try {
        updateStatus('linkedin-status', 'warning', 'Testing...');
        
        const response = await fetch('/api/settings/linkedin/test', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ username, password })
        });

        const result = await response.json();

        if (response.ok) {
            updateStatus('linkedin-status', 'success', 'Connection successful');
            showNotification('LinkedIn connection test passed', 'success');
        } else {
            updateStatus('linkedin-status', 'error', 'Connection failed');
            showNotification('LinkedIn connection test failed: ' + (result.error || 'Unknown error'), 'error');
        }
    } catch (error) {
        console.error('LinkedIn connection test failed:', error);
        updateStatus('linkedin-status', 'error', 'Test failed');
        showNotification('LinkedIn connection test failed: ' + error.message, 'error');
    }
}

// Toggle password visibility
function togglePassword(inputId) {
    const input = document.getElementById(inputId);
    const button = input.nextElementSibling;
    
    if (input.type === 'password') {
        input.type = 'text';
        button.textContent = 'Hide';
    } else {
        input.type = 'password';
        button.textContent = 'Show';
    }
}

// Update status indicator
function updateStatus(elementId, status, text) {
    const element = document.getElementById(elementId);
    element.className = `status-indicator status-${status}`;
    element.textContent = text;
}

// Set loading state
function setLoading(formId, isLoading) {
    const form = document.getElementById(formId);
    if (isLoading) {
        form.classList.add('loading');
    } else {
        form.classList.remove('loading');
    }
}

// Show notification
function showNotification(message, type = 'success') {
    const notification = document.getElementById('notification');
    notification.textContent = message;
    notification.className = `notification ${type}`;
    
    // Show notification
    setTimeout(() => {
        notification.classList.add('show');
    }, 100);
    
    // Hide notification after 3 seconds
    setTimeout(() => {
        notification.classList.remove('show');
    }, 3000);
} 