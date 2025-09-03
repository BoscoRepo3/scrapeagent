// ScrapeAgent Dashboard JavaScript
class Dashboard {
    constructor() {
        this.currentPage = 1;
        this.pageSize = 20;
        this.currentFilters = {
            source: '',
            status: '',
            search: '',
            sortBy: 'time_desc',
            readStatus: '',
            special: ''
        };
        this.currentData = [];
        this.selectedItem = null;
        this.autoRefreshInterval = null;
        this.socket = null;
        this.isConnected = false;
        
        this.init();
    }

    init() {
        this.bindEvents();
        this.restoreViewPreference();
        this.loadStats();
        this.loadData();
        this.initWebSocket();
        this.startAutoRefresh();
    }

    bindEvents() {
        // search function
        const searchInput = document.getElementById('searchInput');
        let searchTimeout;
        searchInput.addEventListener('input', (e) => {
            clearTimeout(searchTimeout);
            searchTimeout = setTimeout(() => {
                this.currentFilters.search = e.target.value;
                this.currentPage = 1;
                this.loadData();
            }, 500);
        });

        // filter function - dropdown version
        document.getElementById('sourceSelect').addEventListener('change', (e) => {
            this.currentFilters.source = e.target.value;
            this.currentPage = 1;
            this.loadData();
        });

        document.getElementById('statusSelect').addEventListener('change', (e) => {
            this.currentFilters.status = e.target.value;
            this.currentPage = 1;
            this.loadData();
        });

        // sort function - dropdown version
        document.getElementById('sortSelect').addEventListener('change', (e) => {
            this.currentFilters.sortBy = e.target.value;
            this.currentPage = 1;
            this.loadData();
        });

        // read status filter
        document.getElementById('readStatusSelect').addEventListener('change', (e) => {
            this.currentFilters.readStatus = e.target.value;
            this.currentPage = 1;
            this.loadData();
        });

        // special filter (saved/favorite)
        document.getElementById('specialSelect').addEventListener('change', (e) => {
            this.currentFilters.special = e.target.value;
            this.currentPage = 1;
            this.loadData();
        });

        // refresh button
        document.getElementById('refreshBtn').addEventListener('click', () => {
            this.loadStats();
            this.loadData();
        });

        // RSS scraper button
        document.getElementById('runRssBtn').addEventListener('click', () => {
            this.runRssScraper();
        });

        // LinkedIn scraper button
        document.getElementById('runLinkedInBtn').addEventListener('click', () => {
            this.runLinkedInScraper();
        });

        // view toggle events
        document.getElementById('gmailViewBtn').addEventListener('click', () => {
            this.switchToGmailView();
        });

        document.getElementById('instagramViewBtn').addEventListener('click', () => {
            this.switchToInstagramView();
        });

        document.getElementById('xiaohongshuViewBtn').addEventListener('click', () => {
            this.switchToXiaohongshuView();
        });

        // modal events
        document.getElementById('modalClose').addEventListener('click', () => {
            this.closeModal();
        });

        document.getElementById('modalCancel').addEventListener('click', () => {
            this.closeModal();
        });

        document.getElementById('modalApprove').addEventListener('click', () => {
            this.updateStatus('approved');
        });

        document.getElementById('modalReject').addEventListener('click', () => {
            this.updateStatus('rejected');
        });

        // click modal outside to close
        document.getElementById('detailModal').addEventListener('click', (e) => {
            if (e.target.id === 'detailModal') {
                this.closeModal();
            }
        });
    }

    async loadStats() {
        try {
            const response = await fetch('/api/stats');
            const data = await response.json();
            
            this.updateStatsDisplay(data);
        } catch (error) {
            console.error('Failed to load stats:', error);
            this.showError('Failed to load stats');
        }
    }

    async loadData() {
        this.showLoading(true);
        
        try {
            const params = new URLSearchParams({
                page: this.currentPage,
                limit: this.pageSize,
                ...this.currentFilters
            });

            const response = await fetch(`/api/data?${params}`);
            const result = await response.json();
            
            this.currentData = result.data;
            this.renderGmailData(result.data);
            this.renderInstagramData(result.data);
            this.renderXiaohongshuData(result.data);
            this.renderPagination(result.pagination);
            
            this.showLoading(false);
        } catch (error) {
            console.error('Failed to load data:', error);
            this.showError('Failed to load data');
            this.showLoading(false);
        }
    }

    updateStatsDisplay(data) {
        // update top stats
        const totalCount = data.total.total || 0;
        const avgScore = data.total.avg_score ? parseFloat(data.total.avg_score).toFixed(2) : '0.00';
        
        document.getElementById('totalCount').textContent = totalCount;
        document.getElementById('avgScore').textContent = avgScore;

        // update sidebar stats
        const statsDetail = document.getElementById('statsDetail');
        const statsMap = {};
        
        data.stats.forEach(stat => {
            const key = `${stat.source}-${stat.status}`;
            statsMap[key] = stat.count;
        });

        const statsHtml = `
            <div class="stats-item">
                <span class="stats-item-label">LinkedIn Pending</span>
                <span class="stats-item-value">${statsMap['linkedin-pending'] || 0}</span>
            </div>
            <div class="stats-item">
                <span class="stats-item-label">LinkedIn Approved</span>
                <span class="stats-item-value">${statsMap['linkedin-approved'] || 0}</span>
            </div>
            <div class="stats-item">
                <span class="stats-item-label">LinkedIn Rejected</span>
                <span class="stats-item-value">${statsMap['linkedin-rejected'] || 0}</span>
            </div>
            <div class="stats-item">
                <span class="stats-item-label">RSS Pending</span>
                <span class="stats-item-value">${statsMap['rss-pending'] || 0}</span>
            </div>
            <div class="stats-item">
                <span class="stats-item-label">RSS Approved</span>
                <span class="stats-item-value">${statsMap['rss-approved'] || 0}</span>
            </div>
            <div class="stats-item">
                <span class="stats-item-label">RSS Rejected</span>
                <span class="stats-item-value">${statsMap['rss-rejected'] || 0}</span>
            </div>
        `;
        
        statsDetail.innerHTML = statsHtml;
    }

    renderGmailData(data) {
        const dataGrid = document.getElementById('gmailGrid');
        
        if (data.length === 0) {
            dataGrid.innerHTML = `
                <div class="empty-state">
                    <span class="material-icons">inbox</span>
                    <h3>No data</h3>
                    <p>Please try adjusting the filter or check the data source</p>
                </div>
            `;
            return;
        }

        const dataHtml = data.map(item => `
            <div class="data-item ${item.is_read ? 'read' : 'unread'}" onclick="dashboard.showDetail(${item.id})">
                <div class="data-item-content">
                    <div class="data-item-header">
                        <div class="data-item-meta">
                            <span class="data-source ${this.getSourceType(item.source)}">${this.getSourceDisplayName(item.source)}</span>
                            <span class="data-status ${item.status}">${this.getStatusText(item.status)}</span>
                            <span class="data-author">${item.author || 'Unknown author'}</span>
                            <span class="data-score">Score: ${this.formatScore(item.relevance_score)}</span>
                            ${this.getStatusIndicators(item)}
                        </div>
                        <div class="data-actions">
                            ${this.getActionButtons(item)}
                            <div class="data-time">
                                ${this.formatDate(item.posted_at || item.created_at)}
                            </div>
                        </div>
                    </div>
                    <div class="data-content">
                        ${this.truncateText(item.content || '', 200)}
                    </div>
                </div>
            </div>
        `).join('');

        dataGrid.innerHTML = dataHtml;
    }

    renderXiaohongshuData(data) {
        const cardGrid = document.getElementById('xiaohongshuGrid');
        
        if (data.length === 0) {
            cardGrid.innerHTML = `
                <div class="empty-state" style="grid-column: 1 / -1; text-align: center; padding: 40px;">
                    <span class="material-icons" style="font-size: 48px; color: var(--text-secondary);">inbox</span>
                    <h3>No data</h3>
                    <p>Please try adjusting the filter or check the data source</p>
                </div>
            `;
            return;
        }

        const cardsHtml = data.map(item => {
            const title = this.getRSSTitle(item);
            const preview = this.truncateText(item.content || '', 80);
            const scoreIcon = this.getScoreIcon(item.relevance_score);
            
            return `
                <div class="xhs-card" onclick="dashboard.showDetail(${item.id})">
                    <div class="xhs-status ${item.status}">${this.getStatusText(item.status)}</div>
                    
                    <div class="xhs-image" style="${this.getImageStyle(item)}">
                        ${this.getImageContent(item, scoreIcon)}
                    </div>
                    
                    <div class="xhs-content">
                        <div class="xhs-title">${title}</div>
                        <div class="xhs-preview">${preview}</div>
                        
                        <div class="xhs-meta">
                            <div class="xhs-author">
                                <span class="material-icons">person</span>
                                <span>${(item.author || 'Unknown').split(' ')[0]}</span>
                            </div>
                            <div class="xhs-score">
                                <span class="material-icons">star</span>
                                <span>${this.formatScore(item.relevance_score)}</span>
                            </div>
                        </div>
                        
                        <div class="xhs-actions">
                            <button class="xhs-action-btn approve" onclick="event.stopPropagation(); dashboard.updateStatus(${item.id}, 'approved')" title="Approve">
                                <span class="material-icons">thumb_up</span>
                            </button>
                            <button class="xhs-action-btn reject" onclick="event.stopPropagation(); dashboard.updateStatus(${item.id}, 'rejected')" title="Reject">
                                <span class="material-icons">thumb_down</span>
                            </button>
                            <button class="xhs-action-btn save ${item.is_saved ? 'active' : ''}" onclick="event.stopPropagation(); dashboard.toggleSaved(${item.id}, ${!item.is_saved})" title="Save">
                                <span class="material-icons">${item.is_saved ? 'bookmark' : 'bookmark_border'}</span>
                            </button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        cardGrid.innerHTML = cardsHtml;
    }

    renderInstagramData(data) {
        const instagramGrid = document.getElementById('instagramGrid');
        
        if (data.length === 0) {
            instagramGrid.innerHTML = `
                <div class="empty-state" style="grid-column: 1 / -1; text-align: center; padding: 40px;">
                    <span class="material-icons" style="font-size: 48px; color: var(--text-secondary);">inbox</span>
                    <h3>No data</h3>
                    <p>Please try adjusting the filter or check the data source</p>
                </div>
            `;
            return;
        }

        const cardsHtml = data.map(item => {
            const title = this.getRSSTitle(item);
            const content = item.content || '';
            const initials = this.getAuthorInitials(item.author);
            const scoreIcon = this.getScoreIcon(item.relevance_score);
            
            return `
                <div class="instagram-card" onclick="dashboard.showDetail(${item.id})">
                    <div class="instagram-status ${item.status}">${this.getStatusText(item.status)}</div>
                    
                    <div class="instagram-card-header">
                        <div class="instagram-avatar">${initials}</div>
                        <div class="instagram-username">${item.author || 'Unknown User'}</div>
                    </div>
                    
                    <div class="instagram-card-image" style="${this.getImageStyle(item)}">
                        ${this.getImageContent(item, scoreIcon)}
                    </div>
                    
                    <div class="instagram-card-content">
                        <div class="instagram-title">${title}</div>
                        <div class="instagram-content">${content}</div>
                        
                        <div class="instagram-actions">
                            <button class="instagram-action-btn approve" onclick="event.stopPropagation(); dashboard.updateStatus(${item.id}, 'approved')" title="Approve">
                                <span class="material-icons">thumb_up</span>
                            </button>
                            <button class="instagram-action-btn reject" onclick="event.stopPropagation(); dashboard.updateStatus(${item.id}, 'rejected')" title="Reject">
                                <span class="material-icons">thumb_down</span>
                            </button>
                            <button class="instagram-action-btn" onclick="event.stopPropagation(); dashboard.toggleSaved(${item.id}, ${!item.is_saved})" title="Save">
                                <span class="material-icons">${item.is_saved ? 'bookmark' : 'bookmark_border'}</span>
                            </button>
                        </div>
                        
                        <div class="instagram-engagement">
                            <span class="material-icons">star</span>
                            <span class="instagram-engagement-text">Relevance Score: ${this.formatScore(item.relevance_score)}</span>
                        </div>
                        
                        <div class="instagram-meta">
                            <span class="instagram-source">${this.getSourceDisplayName(item.source)}</span>
                            <span>${this.formatDate(item.posted_at || item.created_at)}</span>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        instagramGrid.innerHTML = cardsHtml;
    }

    renderPagination(pagination) {
        const paginationContainer = document.getElementById('pagination');
        
        if (pagination.totalPages <= 1) {
            paginationContainer.innerHTML = '';
            return;
        }

        const { page, totalPages, total } = pagination;
        const startItem = (page - 1) * this.pageSize + 1;
        const endItem = Math.min(page * this.pageSize, total);

        let paginationHtml = `
            <button class="pagination-btn ${page === 1 ? 'disabled' : ''}" 
                    onclick="dashboard.goToPage(${page - 1})" 
                    ${page === 1 ? 'disabled' : ''}>
                <span class="material-icons">chevron_left</span>
            </button>
        `;

        // page buttons
        const startPage = Math.max(1, page - 2);
        const endPage = Math.min(totalPages, page + 2);

        if (startPage > 1) {
            paginationHtml += `<button class="pagination-btn" onclick="dashboard.goToPage(1)">1</button>`;
            if (startPage > 2) {
                paginationHtml += `<span class="pagination-info">...</span>`;
            }
        }

        for (let i = startPage; i <= endPage; i++) {
            paginationHtml += `
                <button class="pagination-btn ${i === page ? 'active' : ''}" 
                        onclick="dashboard.goToPage(${i})">
                    ${i}
                </button>
            `;
        }

        if (endPage < totalPages) {
            if (endPage < totalPages - 1) {
                paginationHtml += `<span class="pagination-info">...</span>`;
            }
            paginationHtml += `<button class="pagination-btn" onclick="dashboard.goToPage(${totalPages})">${totalPages}</button>`;
        }

        paginationHtml += `
            <button class="pagination-btn ${page === totalPages ? 'disabled' : ''}" 
                    onclick="dashboard.goToPage(${page + 1})" 
                    ${page === totalPages ? 'disabled' : ''}>
                <span class="material-icons">chevron_right</span>
            </button>
        `;

        paginationHtml += `
            <div class="pagination-info">
                Display ${startItem}-${endItem} of ${total} items
            </div>
        `;

        paginationContainer.innerHTML = paginationHtml;
    }

    goToPage(page) {
        this.currentPage = page;
        this.loadData();
    }

    async showDetail(itemId) {
        const item = this.currentData.find(d => d.id === itemId);
        if (!item) return;

        this.selectedItem = item;
        
        // Mark as read when viewing details
        if (!item.is_read) {
            this.toggleRead(itemId, true, false); // Don't reload data immediately
        }
        
        // Show loading state
        const modalBody = document.getElementById('modalBody');
        modalBody.innerHTML = `
            <div style="text-align: center; padding: 40px;">
                <div class="spinner"></div>
                <p style="margin-top: 16px; color: var(--text-secondary);">Loading details...</p>
            </div>
        `;
        
        document.getElementById('detailModal').classList.add('show');
        
        try {
            // Fetch detailed data with relationships
            const response = await fetch(`/api/data/detail/${itemId}`);
            const detailData = await response.json();
            
            if (!response.ok) {
                throw new Error(detailData.error || 'Failed to fetch details');
            }
            
            const { data, relationships } = detailData;
            
            modalBody.innerHTML = `
                <div style="margin-bottom: 24px;">
                    <strong style="font-size: 18px; color: var(--text-primary);">Data Source:</strong> 
                    <span class="data-source ${this.getSourceType(data.source)}">${this.getSourceDisplayName(data.source)}</span>
                    <a href="${this.getSourceWebsite(data.source)}" target="_blank" style="margin-left: 12px; color: var(--primary-color); text-decoration: none; font-size: 14px;">
                        <span class="material-icons" style="font-size: 16px; vertical-align: middle;">open_in_new</span>
                        Visit Website
                    </a>
                </div>
                ${this.getArticleLink(data)}
                <div style="margin-bottom: 24px;">
                    <strong style="font-size: 18px; color: var(--text-primary);">Source ID:</strong> 
                    <span style="font-size: 16px; font-family: monospace; color: var(--text-secondary);">${data.source_id || 'N/A'}</span>
                </div>
                <div style="margin-bottom: 24px;">
                    <strong style="font-size: 18px; color: var(--text-primary);">Status:</strong> 
                    <span class="data-status ${data.status}">${this.getStatusText(data.status)}</span>
                </div>
                <div style="margin-bottom: 24px;">
                    <strong style="font-size: 18px; color: var(--text-primary);">Author:</strong> 
                    <span style="font-size: 16px;">${data.author || 'Unknown'}</span>
                </div>
                <div style="margin-bottom: 24px;">
                    <strong style="font-size: 18px; color: var(--text-primary);">Relevance Score:</strong> 
                    <span style="font-size: 16px; color: var(--primary-color); font-weight: 500;">${this.formatScore(data.relevance_score)}</span>
                </div>
                <div style="margin-bottom: 24px;">
                    <strong style="font-size: 18px; color: var(--text-primary);">Posted Time:</strong> 
                    <span style="font-size: 16px;">${this.formatExactDate(data.posted_at)}</span>
                </div>
                <div style="margin-bottom: 24px;">
                    <strong style="font-size: 18px; color: var(--text-primary);">Created Time:</strong> 
                    <span style="font-size: 16px;">${this.formatExactDate(data.created_at)}</span>
                </div>
                ${this.renderMediaContent(data.content)}
                ${this.renderRelationships(relationships)}
                ${this.renderMentionedPosts(data)}
                <div style="margin-bottom: 24px;">
                    <strong style="font-size: 18px; color: var(--text-primary);">Content:</strong>
                    <div style="margin-top: 16px; padding: 20px; background-color: #f8f9fa; border-radius: 8px; white-space: pre-wrap; max-height: 400px; overflow-y: auto; font-size: 15px; line-height: 1.6; border: 1px solid var(--border-color);">
                        ${this.cleanContentForDisplay(data.content) || 'No content'}
                    </div>
                </div>
            `;
        } catch (error) {
            console.error('Failed to load detail:', error);
            modalBody.innerHTML = `
                <div style="text-align: center; padding: 40px; color: var(--text-danger);">
                    <span class="material-icons" style="font-size: 48px; margin-bottom: 16px;">error</span>
                    <p>Failed to load details: ${error.message}</p>
                    <button onclick="dashboard.showDetail(${itemId})" style="margin-top: 16px; padding: 8px 16px; background: var(--primary-color); color: white; border: none; border-radius: 4px; cursor: pointer;">
                        Retry
                    </button>
                </div>
            `;
        }
    }

    renderRelationships(relationships) {
        if (!relationships || (!relationships.outgoing?.length && !relationships.incoming?.length)) {
            return '';
        }

        let html = '';

        // Outgoing relationships (what this post mentions/links to)
        if (relationships.outgoing && relationships.outgoing.length > 0) {
            html += `
                <div style="margin-bottom: 24px;">
                    <strong style="font-size: 18px; color: var(--text-primary); display: flex; align-items: center; gap: 8px;">
                        <span class="material-icons" style="font-size: 20px;">link</span>
                        This post mentions/links to:
                    </strong>
                    <div style="margin-top: 12px; border: 1px solid var(--border-color); border-radius: 8px; background: #f8f9fa;">
            `;

            relationships.outgoing.forEach((rel, index) => {
                const borderBottom = index < relationships.outgoing.length - 1 ? 'border-bottom: 1px solid var(--border-color);' : '';
                
                html += `
                    <div style="padding: 16px; ${borderBottom}">
                        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
                            <span class="relationship-type ${rel.type}" style="padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: 500; text-transform: uppercase;">
                                ${rel.type}
                            </span>
                            ${rel.confidenceScore ? `<span style="font-size: 12px; color: var(--text-secondary);">置信度: ${(rel.confidenceScore * 100).toFixed(0)}%</span>` : ''}
                        </div>
                `;

                if (rel.mentionedUser) {
                    const isLinkedInUser = rel.mentionedUser.includes('-') || rel.mentionedUser.startsWith('ACoA');
                    const userUrl = isLinkedInUser ? `https://www.linkedin.com/in/${rel.mentionedUser}` : `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(rel.mentionedUser)}`;
                    
                    html += `
                        <div style="margin-bottom: 8px;">
                            <strong style="color: var(--primary-color);">👤 mentioned user:</strong>
                            <a href="${userUrl}" target="_blank" style="color: var(--primary-color); text-decoration: none; margin-left: 8px; display: inline-flex; align-items: center; gap: 4px;">
                                <span style="font-family: monospace; font-size: 14px;">${rel.mentionedUser}</span>
                                <span class="material-icons" style="font-size: 14px;">open_in_new</span>
                            </a>
                        </div>
                    `;
                }

                if (rel.sourceUrl) {
                    html += `
                        <div style="margin-bottom: 8px;">
                            <strong style="color: var(--primary-color);">🔗 linked to:</strong>
                            <a href="${rel.sourceUrl}" target="_blank" style="color: var(--primary-color); text-decoration: none; margin-left: 8px; display: inline-flex; align-items: center; gap: 4px;">
                                <span style="font-size: 14px;">${rel.linkText || '查看链接'}</span>
                                <span class="material-icons" style="font-size: 14px;">open_in_new</span>
                            </a>
                        </div>
                    `;
                }

                if (rel.targetPost) {
                    html += `
                        <div style="margin-bottom: 8px;">
                            <strong style="color: var(--primary-color);">📄 linked post:</strong>
                            <a href="#" onclick="dashboard.showDetail(${rel.targetPost.id}); return false;" style="color: var(--primary-color); text-decoration: none; margin-left: 8px;">
                                ${rel.targetPost.author} - ${this.truncateText(rel.targetPost.content, 50)}
                            </a>
                        </div>
                    `;
                }

                if (rel.linkText && !rel.sourceUrl) {
                    html += `
                        <div style="margin-bottom: 8px;">
                            <strong style="color: var(--text-secondary);">link text:</strong>
                            <span style="margin-left: 8px; font-style: italic;">"${rel.linkText}"</span>
                        </div>
                    `;
                }

                if (rel.contextSnippet) {
                    html += `
                        <div style="margin-top: 8px; padding: 8px; background: #e9ecef; border-radius: 4px; font-size: 13px; color: var(--text-secondary);">
                            <strong>context:</strong> ${rel.contextSnippet}
                        </div>
                    `;
                }

                html += `</div>`;
            });

            html += `
                    </div>
                </div>
            `;
        }

        // Incoming relationships (what mentions/links to this post)
        if (relationships.incoming && relationships.incoming.length > 0) {
            html += `
                <div style="margin-bottom: 24px;">
                    <strong style="font-size: 18px; color: var(--text-primary); display: flex; align-items: center; gap: 8px;">
                        <span class="material-icons" style="font-size: 20px;">link</span>
                        Referenced by:
                    </strong>
                    <div style="margin-top: 12px; border: 1px solid var(--border-color); border-radius: 8px; background: #f0f8ff;">
            `;

            relationships.incoming.forEach((rel, index) => {
                const borderBottom = index < relationships.incoming.length - 1 ? 'border-bottom: 1px solid var(--border-color);' : '';
                
                html += `
                    <div style="padding: 16px; ${borderBottom}">
                        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
                            <span class="relationship-type ${rel.type}" style="padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: 500; text-transform: uppercase;">
                                ${rel.type}
                            </span>
                            ${rel.confidenceScore ? `<span style="font-size: 12px; color: var(--text-secondary);">confidence: ${(rel.confidenceScore * 100).toFixed(0)}%</span>` : ''}
                        </div>
                        <div style="margin-bottom: 8px;">
                            <strong style="color: var(--primary-color);">📄 source post:</strong>
                            <a href="#" onclick="dashboard.showDetail(${rel.sourcePost.id}); return false;" style="color: var(--primary-color); text-decoration: none; margin-left: 8px;">
                                ${rel.sourcePost.author} - ${this.truncateText(rel.sourcePost.content, 50)}
                            </a>
                        </div>
                `;

                if (rel.contextSnippet) {
                    html += `
                        <div style="margin-top: 8px; padding: 8px; background: #e1f5fe; border-radius: 4px; font-size: 13px; color: var(--text-secondary);">
                            <strong>context:</strong> ${rel.contextSnippet}
                        </div>
                    `;
                }

                html += `</div>`;
            });

            html += `
                    </div>
                </div>
            `;
        }

        return html;
    }

    renderMentionedPosts(data) {
        let mentions = [];
        let linkedPosts = [];

        // 从raw_data中提取mentions和linkedPosts数据
        if (data.raw_data) {
            try {
                const rawData = typeof data.raw_data === 'string' ? JSON.parse(data.raw_data) : data.raw_data;
                mentions = rawData.mentions || [];
                linkedPosts = rawData.linkedPosts || [];
            } catch (e) {
                console.log('Failed to parse raw_data for mentions:', e);
            }
        }

        // 如果没有mentions和链接，不显示此部分
        if (mentions.length === 0 && linkedPosts.length === 0) {
            return '';
        }

        let content = '';

        // 渲染用户mentions
        if (mentions.length > 0) {
            const mentionItems = mentions.map(mention => {
                const icon = mention.type === 'user_mention' ? 'person' : 'alternate_email';
                const linkHtml = mention.url ? 
                    `<a href="${mention.url}" target="_blank" style="color: var(--primary-color); text-decoration: none;">
                        ${mention.text || mention.username}
                        <span class="material-icons" style="font-size: 14px; vertical-align: middle; margin-left: 4px;">open_in_new</span>
                    </a>` :
                    `<span style="color: var(--text-primary);">${mention.text}</span>`;

                return `
                    <div style="
                        display: flex; 
                        align-items: center; 
                        gap: 8px; 
                        padding: 8px 12px; 
                        background: #f0f8ff; 
                        border: 1px solid #b3d9ff; 
                        border-radius: 6px; 
                        margin-bottom: 8px;
                    ">
                        <span class="material-icons" style="color: var(--primary-color); font-size: 18px;">${icon}</span>
                        ${linkHtml}
                        <small style="color: var(--text-secondary); margin-left: auto;">${mention.type.replace('_', ' ')}</small>
                    </div>
                `;
            }).join('');

            content += `
                <div style="margin-bottom: 16px;">
                    <strong style="font-size: 16px; color: var(--text-primary);">
                        👤 User Mentions (${mentions.length})
                    </strong>
                    <div style="margin-top: 8px;">
                        ${mentionItems}
                    </div>
                </div>
            `;
        }

        // 渲染链接的帖子
        if (linkedPosts.length > 0) {
            const linkedPostItems = linkedPosts.map(linkedPost => {
                const icon = linkedPost.type === 'reshared_post' ? 'share' : 
                           linkedPost.type === 'quoted_post' ? 'format_quote' : 'link';
                
                const typeText = linkedPost.type.replace('_', ' ').replace(/^\w/, c => c.toUpperCase());

                return `
                    <div style="
                        padding: 12px; 
                        background: #fff8e1; 
                        border: 1px solid #ffd54f; 
                        border-radius: 8px; 
                        margin-bottom: 12px;
                    ">
                        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
                            <span class="material-icons" style="color: #f57c00; font-size: 18px;">${icon}</span>
                            <strong style="color: #f57c00;">${typeText}</strong>
                        </div>
                        ${linkedPost.text ? `
                            <div style="margin-bottom: 8px; font-size: 14px; color: var(--text-primary);">
                                ${linkedPost.text}
                            </div>
                        ` : ''}
                        <a href="${linkedPost.url}" target="_blank" style="
                            color: var(--primary-color); 
                            text-decoration: none; 
                            font-size: 12px; 
                            display: inline-flex; 
                            align-items: center; 
                            gap: 4px;
                        ">
                            <span class="material-icons" style="font-size: 14px;">link</span>
                            View Original Post
                        </a>
                        <div style="margin-top: 4px; font-size: 11px; color: var(--text-secondary); word-break: break-all;">
                            ${linkedPost.url}
                        </div>
                    </div>
                `;
            }).join('');

            content += `
                <div style="margin-bottom: 16px;">
                    <strong style="font-size: 16px; color: var(--text-primary);">
                        🔗 Linked Posts (${linkedPosts.length})
                    </strong>
                    <div style="margin-top: 8px;">
                        ${linkedPostItems}
                    </div>
                </div>
            `;
        }

        return `
            <div style="margin-bottom: 24px;">
                <strong style="font-size: 18px; color: var(--text-primary);">
                    <span class="material-icons" style="vertical-align: middle; margin-right: 8px; font-size: 20px;">chat_bubble_outline</span>
                    Mentioned Posts & Users
                </strong>
                <div style="margin-top: 16px; padding: 16px; background: #fafafa; border-radius: 8px; border: 1px solid var(--border-color);">
                    ${content}
                </div>
            </div>
        `;
    }

    closeModal() {
        document.getElementById('detailModal').classList.remove('show');
        this.selectedItem = null;
        // Auto refresh data when closing modal to show updated status
        this.loadStats();
        this.loadData();
    }

    async updateStatus(itemIdOrStatus, newStatus = null) {
        let itemId, status;
        
        // Handle both direct calls updateStatus(itemId, status) and modal calls updateStatus(status)
        if (newStatus !== null) {
            // Direct call from card buttons: updateStatus(itemId, status)
            itemId = itemIdOrStatus;
            status = newStatus;
        } else {
            // Modal call: updateStatus(status)
            if (!this.selectedItem) return;
            itemId = this.selectedItem.id;
            status = itemIdOrStatus;
        }

        try {
            const response = await fetch(`/api/data/${itemId}/status`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ status: status })
            });

            if (response.ok) {
                // Close modal only if it was a modal call
                if (newStatus === null) {
                    this.closeModal();
                }
                this.loadStats();
                this.loadData();
                this.showSuccess(`Status updated to: ${this.getStatusText(status)}`);
            }
        } catch (error) {
            console.error('Failed to update status:', error);
            this.showError('Failed to update status');
        }
    }

    showLoading(show) {
        const loading = document.getElementById('loading');
        const gmailGrid = document.getElementById('gmailGrid');
        const instagramGrid = document.getElementById('instagramGrid');
        const xiaohongshuGrid = document.getElementById('xiaohongshuGrid');
        
        if (show) {
            loading.classList.remove('hidden');
            gmailGrid.classList.add('hidden');
            instagramGrid.classList.add('hidden');
            xiaohongshuGrid.classList.add('hidden');
        } else {
            loading.classList.add('hidden');
            gmailGrid.classList.remove('hidden');
            instagramGrid.classList.remove('hidden');
            xiaohongshuGrid.classList.remove('hidden');
        }
    }

    showError(message) {
        // simple error message, can be improved later
        alert('Error: ' + message);
    }

    showSuccess(message) {
        // simple success message, can be improved later
        alert('Success: ' + message);
    }

    showInfo(message) {
        // simple info message
        alert('Info: ' + message);
    }

    async showConfirmDialog(title, message, confirmText = 'Confirm', cancelText = 'Cancel') {
        // Create a promise-based confirmation dialog
        return new Promise((resolve) => {
            const confirmed = confirm(`${title}\n\n${message}\n\nClick OK to ${confirmText.toLowerCase()} or Cancel to ${cancelText.toLowerCase()}.`);
            resolve(confirmed);
        });
    }

    showGGAIExportDialog() {
        return new Promise((resolve) => {
            const modal = document.createElement('div');
            modal.style.cssText = `
                position: fixed; top: 0; left: 0; width: 100%; height: 100%;
                background: rgba(0,0,0,0.5); display: flex; align-items: center;
                justify-content: center; z-index: 10000;
            `;
            
            modal.innerHTML = `
                <div style="
                    background: white; padding: 24px; border-radius: 8px; 
                    box-shadow: 0 4px 20px rgba(0,0,0,0.15); max-width: 500px; width: 90%;
                ">
                    <h3 style="margin: 0 0 16px 0; color: var(--primary-color);">
                        <span class="material-icons" style="vertical-align: middle; margin-right: 8px;">cloud_upload</span>
                        Export to GGAI
                    </h3>
                    <p style="margin: 0 0 20px 0; line-height: 1.5; color: #666;">
                        Choose how you want to export the approved data to GGAI:
                    </p>
                    
                    <div style="margin-bottom: 24px;">
                        <label style="
                            display: block; padding: 12px; border: 2px solid #e9ecef; 
                            border-radius: 8px; margin-bottom: 12px; cursor: pointer;
                            transition: all 0.2s ease;
                        " class="export-option" data-value="url">
                            <input type="radio" name="exportType" value="url" style="margin-right: 12px;">
                            <strong>📎 Send URLs Only (Recommended)</strong>
                            <div style="margin-top: 4px; font-size: 0.9em; color: #666;">
                                Send source URLs and let GGAI automatically fetch and process the latest content. 
                                This saves bandwidth and ensures GGAI gets the most up-to-date information.
                            </div>
                        </label>
                        
                        <label style="
                            display: block; padding: 12px; border: 2px solid #e9ecef; 
                            border-radius: 8px; margin-bottom: 12px; cursor: pointer;
                            transition: all 0.2s ease;
                        " class="export-option" data-value="content">
                            <input type="radio" name="exportType" value="content" style="margin-right: 12px;">
                            <strong>📄 Send Full Content</strong>
                            <div style="margin-top: 4px; font-size: 0.9em; color: #666;">
                                Send the complete scraped content as text. Use this if URLs are not available 
                                or if you want to preserve the exact content at the time of scraping.
                            </div>
                        </label>
                        
                        <label style="
                            display: block; padding: 12px; border: 2px solid #e9ecef; 
                            border-radius: 8px; cursor: pointer;
                            transition: all 0.2s ease;
                        " class="export-option" data-value="auto">
                            <input type="radio" name="exportType" value="auto" checked style="margin-right: 12px;">
                            <strong>🤖 Smart Auto (Current)</strong>
                            <div style="margin-top: 4px; font-size: 0.9em; color: #666;">
                                Automatically choose URL type when available, fallback to content for items without URLs.
                                This is the current behavior.
                            </div>
                        </label>
                    </div>
                    
                    <div style="display: flex; gap: 12px; justify-content: flex-end;">
                        <button class="btn-cancel" style="
                            padding: 10px 20px; border: 1px solid #ddd; background: white;
                            border-radius: 4px; cursor: pointer;
                        ">Cancel</button>
                        <button class="btn-export" style="
                            padding: 10px 20px; border: none; background: var(--primary-color);
                            color: white; border-radius: 4px; cursor: pointer;
                        ">Export to GGAI</button>
                    </div>
                </div>
            `;
            
            const cancelBtn = modal.querySelector('.btn-cancel');
            const exportBtn = modal.querySelector('.btn-export');
            const options = modal.querySelectorAll('.export-option');
            
            // Add hover effects and selection handling
            options.forEach(option => {
                option.addEventListener('mouseenter', () => {
                    option.style.backgroundColor = '#f8f9fa';
                });
                option.addEventListener('mouseleave', () => {
                    const radio = option.querySelector('input[type="radio"]');
                    option.style.backgroundColor = radio.checked ? '#e3f2fd' : 'white';
                });
                option.addEventListener('click', () => {
                    const radio = option.querySelector('input[type="radio"]');
                    radio.checked = true;
                    options.forEach(opt => {
                        opt.style.backgroundColor = 'white';
                        opt.style.borderColor = '#e9ecef';
                    });
                    option.style.backgroundColor = '#e3f2fd';
                    option.style.borderColor = 'var(--primary-color)';
                });
            });
            
            // Set initial selected state
            const checkedOption = modal.querySelector('input[name="exportType"]:checked').closest('.export-option');
            checkedOption.style.backgroundColor = '#e3f2fd';
            checkedOption.style.borderColor = 'var(--primary-color)';
            
            cancelBtn.onclick = () => {
                document.body.removeChild(modal);
                resolve(null);
            };
            
            exportBtn.onclick = () => {
                const selectedType = modal.querySelector('input[name="exportType"]:checked').value;
                document.body.removeChild(modal);
                resolve(selectedType);
            };
            
            modal.onclick = (e) => {
                if (e.target === modal) {
                    document.body.removeChild(modal);
                    resolve(null);
                }
            };
            
            document.body.appendChild(modal);
        });
    }   

    getStatusText(status) {
        const statusMap = {
            'pending': 'Pending',
            'approved': 'Approved',
            'rejected': 'Rejected'
        };
        return statusMap[status] || status;
    }

    getSourceType(source) {
        return source === 'linkedin' ? 'linkedin' : 'rss';
    }

    getSourceDisplayName(source) {
        if (source === 'linkedin') {
            return 'LINKEDIN';
        }
        // provide more friendly display name for different RSS sources         
        const rssSourceNames = {
            'dailyhive': 'Daily Hive',
            'storeys': 'Storeys',
            'connectcre_ontario': 'ConnectCRE Ontario',
            'connectcre_pacific': 'ConnectCRE Pacific'
        };
        return rssSourceNames[source] || 'RSS';
    }

    getSourceWebsite(source) {
        const sourceWebsites = {
            'linkedin': 'https://linkedin.com',
            'dailyhive': 'https://dailyhive.com/vancouver',
            'storeys': 'https://storeys.com',
            'connectcre_ontario': 'https://www.connectcre.ca',
            'connectcre_pacific': 'https://www.connectcre.ca'
        };
        return sourceWebsites[source] || '#';
    }

    getExportModeText(exportType) {
        const modeTexts = {
            'url': '📎 URLs Only',
            'content': '📄 Full Content',
            'auto': '🤖 Smart Auto'
        };
        return modeTexts[exportType] || exportType;
    }

    getArticleLink(item) {
        // try to extract the article link from raw_data
        if (item.raw_data && typeof item.raw_data === 'object') {
            const link = item.raw_data.link || item.raw_data.url || item.raw_data.guid;
            if (link) {
                return `
                    <div style="margin-bottom: 24px;">
                        <strong style="font-size: 18px; color: var(--text-primary);">Article Link:</strong> 
                        <br>
                        <a href="${link}" target="_blank" style="margin-top: 8px; display: inline-flex; align-items: center; gap: 8px; color: var(--primary-color); text-decoration: none; font-size: 14px; padding: 8px 12px; border: 1px solid var(--primary-color); border-radius: 6px; transition: var(--transition);">
                            <span class="material-icons" style="font-size: 16px;">link</span>
                            View Original Article
                        </a>
                        <div style="margin-top: 8px; font-size: 12px; color: var(--text-secondary); word-break: break-all;">
                            ${link}
                        </div>
                    </div>
                `;
            }
        }
        return '';
    }

    getStatusIndicators(item) {
        let indicators = '';
        if (!item.is_read) {
            indicators += '<span class="status-indicator unread-indicator">●</span>';
        }
        if (item.is_saved) {
            indicators += '<span class="status-indicator saved-indicator" title="Saved for later">📋</span>';
        }
        if (item.is_favorite) {
            indicators += '<span class="status-indicator favorite-indicator" title="Favorite">⭐</span>';
        }
        return indicators;
    }

    getActionButtons(item) {
        return `
            <div class="action-buttons">
                <button class="action-btn ${item.is_read ? 'read' : 'unread'}" 
                        onclick="dashboard.toggleRead(${item.id}, ${!item.is_read}); event.stopPropagation();" 
                        title="${item.is_read ? 'Mark as unread' : 'Mark as read'}">
                    <span class="material-icons">${item.is_read ? 'mark_email_unread' : 'mark_email_read'}</span>
                </button>
                <button class="action-btn ${item.is_saved ? 'active' : ''}" 
                        onclick="dashboard.toggleSaved(${item.id}, ${!item.is_saved}); event.stopPropagation();" 
                        title="${item.is_saved ? 'Remove from saved' : 'Save for later'}">
                    <span class="material-icons">${item.is_saved ? 'bookmark' : 'bookmark_border'}</span>
                </button>
                <button class="action-btn ${item.is_favorite ? 'active' : ''}" 
                        onclick="dashboard.toggleFavorite(${item.id}, ${!item.is_favorite}); event.stopPropagation();" 
                        title="${item.is_favorite ? 'Remove from favorites' : 'Add to favorites'}">
                    <span class="material-icons">${item.is_favorite ? 'favorite' : 'favorite_border'}</span>
                </button>
            </div>
        `;
    }

    formatDate(dateString) {
        if (!dateString) return 'Unknown time';
        
        const date = new Date(dateString);
        const now = new Date();
        const diffMs = now - date;
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
        
        if (diffDays === 0) {
            return 'Today ' + date.toLocaleTimeString('en-US', { 
                hour: '2-digit', 
                minute: '2-digit' 
            });
        } else if (diffDays === 1) {
            return 'Yesterday ' + date.toLocaleTimeString('en-US', { 
                hour: '2-digit', 
                minute: '2-digit' 
            });
        } else if (diffDays < 7) {
            return `${diffDays} days ago`;
        } else {
            return date.toLocaleDateString('en-US') + ' ' + 
                   date.toLocaleTimeString('en-US', { 
                       hour: '2-digit', 
                       minute: '2-digit' 
                   });
        }
    }

    truncateText(text, maxLength) {
        if (!text) return '';
        if (text.length <= maxLength) return text;
        return text.substring(0, maxLength) + '...';
    }

    /**
     * Get the actual RSS title from raw_data, with fallback to content extraction
     */
    getRSSTitle(item) {
        // First try to get the actual RSS title from raw_data
        if (item.raw_data && item.raw_data.title) {
            return item.raw_data.title.trim();
        }
        
        // Fallback to old extraction method for non-RSS items
        return this.extractTitle(item.content) || 'Untitled';
    }

    extractTitle(content) {
        if (!content) return '';
        
        // Try to extract title from content
        const sentences = content.split(/[.!?]+/);
        if (sentences.length > 0 && sentences[0].trim().length > 0) {
            // Use first sentence if it's reasonable length (10-80 chars)
            const firstSentence = sentences[0].trim();
            if (firstSentence.length >= 10 && firstSentence.length <= 80) {
                return firstSentence;
            }
        }
        
        // Fallback to first 60 characters
        return content.substring(0, 60);
    }

    getAuthorInitials(author) {
        if (!author) return '?';
        
        // Get initials from author name
        const words = author.split(' ').filter(word => word.length > 0);
        if (words.length === 1) {
            // Single word - take first 2 characters
            return author.substring(0, 2).toUpperCase();
        } else {
            // Multiple words - take first letter of first two words
            return (words[0][0] + (words[1] ? words[1][0] : '')).toUpperCase();
        }
    }

    getScoreIcon(score) {
        if (!score || score === 0) return 'help_outline';
        if (score >= 0.8) return 'star';
        if (score >= 0.6) return 'thumb_up';
        if (score >= 0.4) return 'lightbulb';
        if (score >= 0.2) return 'info';
        return 'trending_down';
    }

    /**
     * Get image style for Instagram card
     */
    getImageStyle(item) {
        if (item.primary_image_url) {
            return `background-image: url('${item.primary_image_url}'); background-size: cover; background-position: center; background-repeat: no-repeat;`;
        }
        return `background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);`;
    }

    /**
     * Get image content for Instagram card
     */
    getImageContent(item, scoreIcon) {
        if (item.primary_image_url) {
            // If there's an image, show score icon as overlay
            return `<div class="image-overlay"><span class="material-icons score-icon">${scoreIcon}</span></div>`;
        } else {
            // If no image, show score icon in center (original behavior)
            return `<span class="material-icons">${scoreIcon}</span>`;
        }
    }

    async toggleRead(itemId, isRead, shouldReload = true) {
        try {
            const response = await fetch(`/api/data/${itemId}/read`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ isRead })
            });

            if (response.ok) {
                if (shouldReload) {
                    this.loadStats();
                    this.loadData();
                }
                // Remove success notification for read/unread
            } else {
                throw new Error('Update failed');
            }
        } catch (error) {
            console.error('Failed to update read status:', error);
            this.showError('Failed to update read status');
        }
    }

    async toggleSaved(itemId, isSaved) {
        try {
            const response = await fetch(`/api/data/${itemId}/save`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ isSaved })
            });

            if (response.ok) {
                this.loadStats();
                this.loadData();
                // Remove success notification for save/unsave
            } else {
                throw new Error('Update failed');
            }
        } catch (error) {
            console.error('Failed to update saved status:', error);
            this.showError('Failed to update saved status');
        }
    }

    async toggleFavorite(itemId, isFavorite) {
        try {
            const response = await fetch(`/api/data/${itemId}/favorite`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ isFavorite })
            });

            if (response.ok) {
                this.loadStats();
                this.loadData();
                // Remove success notification for favorite/unfavorite
            } else {
                throw new Error('Update failed');
            }
        } catch (error) {
            console.error('Failed to update favorite status:', error);
            this.showError('Failed to update favorite status');
        }
    }

    formatScore(score) {
        if (!score && score !== 0) return '0.00';
        return parseFloat(score).toFixed(2);
    }

    formatExactDate(dateString) {
        if (!dateString) return 'Unknown time';
        
        const date = new Date(dateString);
        const options = {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            timeZoneName: 'short'
        };
        
        return date.toLocaleDateString('en-US', options);
    }

    initWebSocket() {
        try {
            // Connect to WebSocket server
            this.socket = io();
            
            this.socket.on('connect', () => {
                console.log('🔌 WebSocket connected');
                this.isConnected = true;
                this.socket.emit('join-updates');
                this.showConnectionStatus(true);
            });
            
            this.socket.on('disconnect', () => {
                console.log('🔌 WebSocket disconnected');
                this.isConnected = false;
                this.showConnectionStatus(false);
            });
            
            this.socket.on('data-update', (data) => {
                console.log('📊 Received data update:', data);
                this.handleDataUpdate(data);
            });
            
            this.socket.on('connect_error', (error) => {
                console.error('❌ WebSocket connection error:', error);
                this.isConnected = false;
                this.showConnectionStatus(false);
            });
        } catch (error) {
            console.error('❌ Failed to initialize WebSocket:', error);
        }
    }

    handleDataUpdate(updateData) {
        const { type, stats, latestArticles, timestamp } = updateData;
        
        // Show notification
        this.showUpdateNotification(type, latestArticles);
        
        // Update stats if provided
        if (stats) {
            this.updateStatsDisplay(stats);
        }
        
        // Auto-refresh current page if we're on the first page
        if (this.currentPage === 1 && this.currentFilters.search === '') {
            console.log('🔄 Auto-refreshing data due to update');
            this.loadData();
        }
    }

    showUpdateNotification(type, articles) {
        const count = articles ? articles.length : 0;
        let message = '';
        
        switch (type) {
            case 'new-data':
                message = `📊 found ${count} new data`;
                break;
            case 'manual-update':
                message = `🔄 data updated manually`;
                break;
            default:
                message = `📊 data updated`;
        }
        
        this.showSuccess(message);
    }

    showConnectionStatus(connected) {
        const statusElement = document.getElementById('connection-status');
        if (statusElement) {
            statusElement.textContent = connected ? '🟢 real-time connection' : '🔴 connection lost';  
            statusElement.className = connected ? 'status-connected' : 'status-disconnected';
        }
    }       

    startAutoRefresh() {
        // If WebSocket is connected, reduce auto-refresh frequency
        const interval = this.isConnected ? 60000 : 30000; // 60s if connected, 30s if not
        
        this.autoRefreshInterval = setInterval(() => {
            // Only refresh if modal is not open to avoid interrupting user
            if (!document.getElementById('detailModal').classList.contains('show')) {
                if (!this.isConnected) {
                    // Only auto-refresh if WebSocket is not connected
                    this.loadStats();
                    this.loadData();
                }
            }
        }, interval);
        
        console.log(`🔄 Auto refresh started (${interval/1000}s interval)`);
    }

    stopAutoRefresh() {
        if (this.autoRefreshInterval) {
            clearInterval(this.autoRefreshInterval);
            this.autoRefreshInterval = null;
            console.log('⏹️ Auto refresh stopped');
        }
    }

    // Extract media content from post content
    extractMediaFromContent(content) {
        if (!content) return { images: [], videos: [], articles: [] };
        
        const media = { images: [], videos: [], articles: [] };
        
        // Extract images
        const imageMatch = content.match(/\[📷 Images?: ([^\]]+)\]/);
        if (imageMatch) {
            const imageUrls = imageMatch[1].split(', ').map(url => url.trim());
            media.images = imageUrls;
        }
        
        // Extract videos
        const videoMatch = content.match(/\[🎥 Contains video - please view original post\]/);
        if (videoMatch) {
            media.videos = ['video'];
        }
        
        // Extract articles
        const articleMatch = content.match(/\[📄 Shared article: ([^\]]+)\]/);
        if (articleMatch) {
            media.articles = [articleMatch[1]];
        }
        
        return media;
    }

    // Render media content section
    renderMediaContent(content) {
        const media = this.extractMediaFromContent(content);
        
        if (media.images.length === 0 && media.videos.length === 0 && media.articles.length === 0) {
            return '';
        }
        
        let html = `
            <div style="margin-bottom: 24px;">
                <strong style="font-size: 18px; color: var(--text-primary); display: flex; align-items: center; gap: 8px;">
                    <span class="material-icons" style="font-size: 20px;">perm_media</span>
                    Media Content:
                </strong>
                <div style="margin-top: 12px; border: 1px solid var(--border-color); border-radius: 8px; background: #f8f9fa;">
        `;
        
        // Images section
        if (media.images.length > 0) {
            html += `
                <div style="padding: 16px; border-bottom: 1px solid var(--border-color);">
                    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
                        <span style="font-size: 18px;">📷</span>
                        <strong style="color: var(--text-primary);">Images (${media.images.length})</strong>
                    </div>
                    <div style="display: flex; flex-wrap: wrap; gap: 8px;">
            `;
            
            media.images.forEach((imageUrl, index) => {
                html += `
                    <button onclick="window.open('${imageUrl}', '_blank')" 
                            style="padding: 8px 16px; background: var(--primary-color); color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 14px; display: flex; align-items: center; gap: 6px;">
                        <span class="material-icons" style="font-size: 16px;">image</span>
                        View Image ${index + 1}
                    </button>
                `;
            });
            
            html += `
                    </div>
                </div>
            `;
        }
        
        // Videos section
        if (media.videos.length > 0) {
            html += `
                <div style="padding: 16px; ${media.articles.length > 0 ? 'border-bottom: 1px solid var(--border-color);' : ''}">
                    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
                        <span style="font-size: 18px;">🎥</span>
                        <strong style="color: var(--text-primary);">Video Content</strong>
                    </div>
                    <div style="padding: 12px; background: #fff3cd; border: 1px solid #ffeaa7; border-radius: 4px; color: #856404;">
                        <span class="material-icons" style="font-size: 16px; vertical-align: middle; margin-right: 8px;">info</span>
                        This post contains video content. Please view the original post to watch the video.
                    </div>
                </div>
            `;
        }
        
        // Articles section
        if (media.articles.length > 0) {
            html += `
                <div style="padding: 16px;">
                    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
                        <span style="font-size: 18px;">📄</span>
                        <strong style="color: var(--text-primary);">Shared Article</strong>
                    </div>
                    <div style="padding: 12px; background: #e3f2fd; border: 1px solid #bbdefb; border-radius: 4px; color: var(--text-primary);">
                        <span class="material-icons" style="font-size: 16px; vertical-align: middle; margin-right: 8px;">article</span>
                        ${media.articles[0]}
                    </div>
                </div>
            `;
        }
        
        html += `
                </div>
            </div>
        `;
        
        return html;
    }

    // Clean content for display (remove media markers)
    cleanContentForDisplay(content) {
        if (!content) return content;
        
        // Remove image markers
        content = content.replace(/\[📷 Images?: [^\]]+\]/g, '');
        
        // Remove video markers
        content = content.replace(/\[🎥 Contains video - please view original post\]/g, '');
        
        // Remove article markers
        content = content.replace(/\[📄 Shared article: [^\]]+\]/g, '');
        
        // Clean up extra whitespace
        content = content.replace(/\n\s*\n\s*\n/g, '\n\n').trim();
        
        return content;
    }

    // Export approved data as CSV
    async exportApprovedCSV() {
        try {
            this.showSuccess('Preparing CSV export...');
            
            const response = await fetch('/api/export/approved/csv');
            
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || 'Export failed');
            }
            
            // Create blob and download
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `approved_artifacts_${new Date().toISOString().split('T')[0]}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
            
            this.showSuccess('CSV file downloaded successfully!');
        } catch (error) {
            console.error('Failed to export CSV:', error);
            this.showError(`Failed to export CSV: ${error.message}`);
        }
    }

    // Export approved data to GGAI via API
    async exportApprovedJSON() {
        try {
            // Show export type selection dialog
            const exportType = await this.showGGAIExportDialog();
            
            if (!exportType) {
                return; // User cancelled
            }
            
            this.showInfo('Sending data to GGAI API... This may take a few moments.');
            
            const response = await fetch('/api/export/ggai/api', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    export_type: exportType
                })
            });
            
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || 'GGAI API export failed');
            }
            
            const result = await response.json();
            
            if (result.success) {
                this.showSuccess(`Successfully exported ${result.successCount}/${result.totalRecords} approved records to GGAI!`);
            } else {
                this.showError(`Export partially failed: ${result.successCount}/${result.totalRecords} successful. ${result.errorCount} errors.`);
            }
            
            // Show GGAI API export info
            this.showGGAIAPIInfo(result);
        } catch (error) {
            console.error('Failed to export to GGAI API:', error);
            this.showError(`Failed to export to GGAI API: ${error.message}`);
        }
    }

    // Run RSS scraper
    async runRssScraper() {
        try {
            const button = document.getElementById('runRssBtn');
            const originalText = button.innerHTML;
            
            // Disable button and show loading
            button.disabled = true;
            button.innerHTML = '<span class="material-icons rotating">refresh</span> Running RSS Scraper...';
            
            // Show patience message
            this.showInfo('RSS Scraper started! This may take up to 30 seconds, please be patient...');
            
            const response = await fetch('/api/run/rss', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                }
            });
            
            const result = await response.json();
            
            if (result.success) {
                this.showSuccess(`✅ RSS Scraper completed successfully!`);
                // Refresh data after successful run
                setTimeout(() => {
                    this.loadStats();
                    this.loadData();
                }, 1000);
            } else {
                this.showError(`❌ RSS Scraper failed: ${result.error}`);
            }
        } catch (error) {
            console.error('RSS Scraper error:', error);
            this.showError('❌ Failed to run RSS Scraper');
        } finally {
            // Re-enable button
            const button = document.getElementById('runRssBtn');
            button.disabled = false;
            button.innerHTML = '<span class="material-icons">rss_feed</span> Run RSS Scraper';
        }
    }

    // Run LinkedIn scraper
    async runLinkedInScraper() {
        try {
            const button = document.getElementById('runLinkedInBtn');
            const originalText = button.innerHTML;
            
            // Disable button and show loading
            button.disabled = true;
            button.innerHTML = '<span class="material-icons rotating">refresh</span> Running Enhanced LinkedIn...';
            
            // Show patience message
            this.showInfo('Enhanced LinkedIn Scraper started! This may take up to 90 seconds, please be patient...');
            
            const response = await fetch('/api/run/linkedin', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                }
            });
            
            const result = await response.json();
            
            if (result.success) {
                this.showSuccess(`✅ Enhanced LinkedIn Scraper completed successfully!`);
                // Refresh data after successful run
                setTimeout(() => {
                    this.loadStats();
                    this.loadData();
                }, 1000);
            } else {
                this.showError(`❌ Enhanced LinkedIn Scraper failed: ${result.error}`);
            }
        } catch (error) {
            console.error('LinkedIn Scraper error:', error);
            this.showError('❌ Failed to run Enhanced LinkedIn Scraper');
        } finally {
            // Re-enable button
            const button = document.getElementById('runLinkedInBtn');
            button.disabled = false;
            button.innerHTML = '<span class="material-icons">business</span> Run Enhanced LinkedIn';
        }
    }

    // Refresh LinkedIn Cookie
    async refreshLinkedInCookie() {
        try {
            const button = document.getElementById('refreshCookieBtn');
            const originalText = button.innerHTML;
            
            // Disable button and show loading
            button.disabled = true;
            button.innerHTML = '<span class="material-icons rotating">refresh</span> Updating Cookie...';
            
            // Show patience message
            this.showInfo('LinkedIn Cookie update started! This may take up to 30 seconds, please be patient...');
            
            const response = await fetch('/api/refresh-cookie', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                }
            });
            
            const result = await response.json();
            
            if (result.success) {
                this.showSuccess(`✅ LinkedIn Cookie updated successfully!`);
            } else {
                this.showError(`❌ Failed to update LinkedIn Cookie: ${result.error}`);
            }
        } catch (error) {
            console.error('Cookie refresh error:', error);
            this.showError('❌ Failed to refresh LinkedIn Cookie');
        } finally {
            // Re-enable button
            const button = document.getElementById('refreshCookieBtn');
            button.disabled = false;
            button.innerHTML = '<span class="material-icons">refresh</span> Update LinkedIn Cookie';
        }
    }

    // Show GGAI email integration information
    showGGAIEmailInfo(data) {
        const modal = document.getElementById('detailModal');
        const modalBody = document.getElementById('modalBody');
        
        modalBody.innerHTML = `
            <div style="margin-bottom: 24px;">
                <h3 style="color: var(--primary-color); margin-bottom: 16px;">
                    <span class="material-icons" style="vertical-align: middle; margin-right: 8px;">email</span>
                    GGAI Email Sent Successfully
                </h3>
                <p style="margin-bottom: 16px;">Successfully sent <strong>${data.totalRecords}</strong> approved artifacts to GGAI via email.</p>
                
                <div style="background-color: #d4edda; padding: 16px; border-radius: 8px; margin-bottom: 16px; border-left: 4px solid #28a745;">
                    <h4 style="margin-bottom: 12px;">✅ Email Details:</h4>
                    <ul style="margin: 0; padding-left: 20px;">
                        <li>Sent Time: ${data.exportedAt}</li>
                        <li>Total Records: ${data.totalRecords}</li>
                        <li>From: boscozeng2023@gmail.com</li>
                        <li>To: ${data.sentTo}</li>
                        <li>Format: HTML email with resource links</li>
                    </ul>
                </div>

                <div style="background-color: #e3f2fd; padding: 16px; border-radius: 8px; border-left: 4px solid var(--primary-color);">
                    <h4 style="margin-bottom: 12px;">📧 Email Content Includes:</h4>
                    <ul style="margin: 0; padding-left: 20px;">
                        <li>Each artifact with full content preview</li>
                        <li>Direct source links for LinkedIn and RSS feeds</li>
                        <li>Author information and relevance scores</li>
                        <li>Metadata including creation dates and status</li>
                        <li>Professional HTML formatting for easy reading</li>
                    </ul>
                </div>

                <div style="background-color: #fff3cd; padding: 16px; border-radius: 8px; border-left: 4px solid #ffc107; margin-top: 16px;">
                    <h4 style="margin-bottom: 12px;">⚠️ Next Steps:</h4>
                    <ol style="margin: 0; padding-left: 20px;">
                        <li>Check the recipient's email inbox</li>
                        <li>Review the approved artifacts with source links</li>
                        <li>Process the content for GGAI integration</li>
                        <li>Monitor promotion_log table for results</li>
                    </ol>
                </div>
            </div>
        `;
        
        // Hide action buttons for this modal
        document.getElementById('modalApprove').style.display = 'none';
        document.getElementById('modalReject').style.display = 'none';
        
        modal.style.display = 'block';
        this.selectedItem = null;
    }

    // Show GGAI API integration information
    showGGAIAPIInfo(data) {
        const modal = document.getElementById('detailModal');
        const modalBody = document.getElementById('modalBody');
        
        const statusColor = data.success ? '#28a745' : (data.errorCount > 0 ? '#ffc107' : '#dc3545');
        const statusBg = data.success ? '#d4edda' : (data.errorCount > 0 ? '#fff3cd' : '#f8d7da');
        const statusIcon = data.success ? 'check_circle' : (data.errorCount > 0 ? 'warning' : 'error');
        
        let errorsSection = '';
        if (data.errors && data.errors.length > 0) {
            errorsSection = `
                <div style="background-color: #f8d7da; padding: 16px; border-radius: 8px; border-left: 4px solid #dc3545; margin-top: 16px;">
                    <h4 style="margin-bottom: 12px;">
                        <span class="material-icons" style="vertical-align: middle; margin-right: 8px; color: #dc3545;">error</span>
                        Errors (${data.errors.length})
                    </h4>
                    <ul style="margin: 0; padding-left: 20px; max-height: 200px; overflow-y: auto;">
                        ${data.errors.slice(0, 5).map(error => `<li>Artifact ${error.artifact_id}: ${error.error}</li>`).join('')}
                        ${data.errors.length > 5 ? `<li><em>... and ${data.errors.length - 5} more errors</em></li>` : ''}
                    </ul>
                </div>
            `;
        }
        
        modalBody.innerHTML = `
            <div style="margin-bottom: 24px;">
                <h3 style="color: var(--primary-color); margin-bottom: 16px;">
                    <span class="material-icons" style="vertical-align: middle; margin-right: 8px;">${statusIcon}</span>
                    GGAI API Export ${data.success ? 'Completed' : 'Partially Failed'}
                </h3>
                <p style="margin-bottom: 16px;">
                    ${data.success ? 
                        `Successfully exported <strong>${data.successCount}</strong> approved artifacts to GGAI.` :
                        `Export completed with <strong style="color: #28a745;">${data.successCount} successful</strong> and <strong style="color: #dc3545;">${data.errorCount} failed</strong> artifacts.`
                    }
                </p>
                
                <div style="background-color: ${statusBg}; padding: 16px; border-radius: 8px; border-left: 4px solid ${statusColor}; margin-bottom: 16px;">
                    <h4 style="margin-bottom: 12px;">Export Summary:</h4>
                    <ul style="margin: 0; padding-left: 20px;">
                        <li>Total Records: <strong>${data.totalRecords}</strong></li>
                        <li>Successful: <strong style="color: #28a745;">${data.successCount}</strong></li>
                        <li>Failed: <strong style="color: #dc3545;">${data.errorCount}</strong></li>
                        <li>Export Mode: <strong>${this.getExportModeText(data.exportType)}</strong></li>
                        <li>Export Time: <strong>${new Date(data.exportedAt).toLocaleString()}</strong></li>
                        <li>GGAI Channel: <strong>${data.ggaiConfig.channelId}</strong></li>
                        <li>GGAI User: <strong>${data.ggaiConfig.userId}</strong></li>
                    </ul>
                </div>

                <div style="background-color: #e3f2fd; padding: 16px; border-radius: 8px; border-left: 4px solid var(--primary-color); margin-bottom: 16px;">
                    <h4 style="margin-bottom: 12px;">
                        <span class="material-icons" style="vertical-align: middle; margin-right: 8px;">api</span>
                        GGAI Integration Details
                    </h4>
                    <ul style="margin: 0; padding-left: 20px;">
                        <li>API Endpoint: <code>${data.ggaiConfig.baseURL}/artifact/</code></li>
                        <li>Data sent directly to GGAI system</li>
                        <li>Each artifact includes source links and metadata</li>
                        <li>Artifacts tagged with 'scrapeagent' and 'real-estate'</li>
                        <li>Original ScrapeAgent IDs preserved in metadata</li>
                    </ul>
                </div>

                ${errorsSection}

                <div style="background-color: #f8f9fa; padding: 16px; border-radius: 8px;">
                    <h4 style="margin-bottom: 12px;">
                        <span class="material-icons" style="vertical-align: middle; margin-right: 8px;">trending_up</span>
                        What Happens Next
                    </h4>
                    <ol style="margin: 0; padding-left: 20px;">
                        <li>Artifacts are now available in the GGAI system</li>
                        <li>GGAI will process and vectorize the content</li>
                        <li>Content will be searchable via GGAI completion APIs</li>
                        <li>Geographic entities and organizations are automatically extracted</li>
                        <li>You can query this data using GGAI's Q&A and summary features</li>
                    </ol>
                </div>
            </div>
        `;
        
        // Hide action buttons for this modal and show close button
        document.getElementById('modalApprove').style.display = 'none';
        document.getElementById('modalReject').style.display = 'none';
        document.getElementById('modalCancel').style.display = 'inline-block';
        document.getElementById('modalCancel').textContent = 'Close';
        
        modal.style.display = 'block';
        this.selectedItem = null;
    }

    switchToGmailView() {
        document.body.className = 'gmail-view';
        
        // Update button states
        document.getElementById('gmailViewBtn').classList.add('active');
        document.getElementById('instagramViewBtn').classList.remove('active');
        document.getElementById('xiaohongshuViewBtn').classList.remove('active');
        
        // Save preference
        localStorage.setItem('dashboardView', 'gmail');
        
        console.log('Switched to Gmail view');
    }

    switchToInstagramView() {
        document.body.className = 'instagram-view';
        
        // Update button states
        document.getElementById('instagramViewBtn').classList.add('active');
        document.getElementById('gmailViewBtn').classList.remove('active');
        document.getElementById('xiaohongshuViewBtn').classList.remove('active');
        
        // Save preference
        localStorage.setItem('dashboardView', 'instagram');
        
        console.log('Switched to Instagram view');
    }

    switchToXiaohongshuView() {
        document.body.className = 'xiaohongshu-view';
        
        // Update button states
        document.getElementById('xiaohongshuViewBtn').classList.add('active');
        document.getElementById('gmailViewBtn').classList.remove('active');
        document.getElementById('instagramViewBtn').classList.remove('active');
        
        // Save preference
        localStorage.setItem('dashboardView', 'xiaohongshu');
        
        console.log('Switched to Xiaohongshu view');
    }

    restoreViewPreference() {
        const savedView = localStorage.getItem('dashboardView') || 'xiaohongshu';
        if (savedView === 'gmail') {
            this.switchToGmailView();
        } else if (savedView === 'instagram') {
            this.switchToInstagramView();
        } else {
            this.switchToXiaohongshuView();
        }
    }
}

// initialize Dashboard
const dashboard = new Dashboard(); 