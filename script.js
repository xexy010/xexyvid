// Global state
let videoDatabase = [];
let currentVideoList = [];
let videosDisplayedCount = 0;
const VIDEOS_PER_PAGE = 50;
let currentFilter = 'all';
let currentSearchTerm = '';

// Provider configurations for embed URL generation
const providerConfigs = {
    youtube: {
        name: "YouTube",
        embedUrl: (videoId) => `https://www.youtube.com/embed/${videoId}`,
        watchUrl: (videoId) => `https://www.youtube.com/watch?v=${videoId}`,
        extractId: (url) => {
            const patterns = [
                /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/,
                /^[a-zA-Z0-9_-]{11}$/
            ];
            for (let pattern of patterns) {
                const match = url.match(pattern);
                if (match) return match[1];
            }
            return null;
        }
    },
    vimeo: {
        name: "Vimeo",
        embedUrl: (videoId) => `https://player.vimeo.com/video/${videoId}`,
        watchUrl: (videoId) => `https://vimeo.com/${videoId}`,
        extractId: (url) => {
            const patterns = [
                /vimeo\.com\/(?:.*\/)?(\d+)/,
                /^\d+$/
            ];
            for (let pattern of patterns) {
                const match = url.match(pattern);
                if (match) return match[1];
            }
            return null;
        }
    },
    dailymotion: {
        name: "Dailymotion",
        embedUrl: (videoId) => `https://www.dailymotion.com/embed/video/${videoId}`,
        watchUrl: (videoId) => `https://www.dailymotion.com/video/${videoId}`,
        extractId: (url) => {
            const patterns = [
                /dailymotion\.com\/video\/([a-zA-Z0-9]+)/,
                /^[a-zA-Z0-9]+$/
            ];
            for (let pattern of patterns) {
                const match = url.match(pattern);
                if (match) return match[1];
            }
            return null;
        }
    },
    xvideos: {
        name: "XVideos",
        embedUrl: (videoId) => `https://www.xvideos.com/embedframe/${videoId}`,
        watchUrl: (videoId) => `https://www.xvideos.com/.${videoId}`,
        extractId: (url) => {
            const patterns = [
                /xvideos\.com\/video\.([a-zA-Z0-9]+)/, // New format: video.ueimalb3aab
                /xvideos\.com\/video(\d+)/, // Old format: video12345
                /^[a-zA-Z0-9]+$/ // Direct ID input
            ];
            for (let pattern of patterns) {
                const match = url.match(pattern);
                if (match) return match[1] || match[0];
            }
            return null;
        }
    },
    pornhub: {
        name: "Pornhub",
        embedUrl: (videoId) => `https://www.pornhub.com/embed/${videoId}`,
        watchUrl: (videoId) => `https://www.pornhub.com/view_video.php?viewkey=${videoId}`,
        extractId: (url) => {
            const patterns = [
                /pornhub\.com\/view_video\.php\?viewkey=([a-zA-Z0-9]+)/,
                /pornhub\.com\/embed\/([a-zA-Z0-9]+)/,
                /^[a-zA-Z0-9]+$/ // For direct viewkey input
            ];
            for (let pattern of patterns) {
                const match = url.match(pattern);
                if (match) return match[1] || match[0];
            }
            return null;
        }
    },
    twitch: {
        name: "Twitch",
        embedUrl: (videoId) => `https://player.twitch.tv/?video=${videoId}&parent=${window.location.hostname}`,
        watchUrl: (videoId) => `https://www.twitch.tv/videos/${videoId}`,
        extractId: (url) => {
            const patterns = [
                /twitch\.tv\/videos\/(\d+)/,
                /^\d+$/ // For direct video ID
            ];
            for (let pattern of patterns) {
                const match = url.match(pattern);
                if (match) return match[1] || match[0];
            }
            return null;
        }
    },
    // Generic provider for any site with iframe support
    generic: {
        name: "Generic",
        embedUrl: (url) => url, // Use the URL directly as embed
        watchUrl: (url) => url,
        extractId: (url) => {
            // For generic URLs, return the full URL as the "ID"
            try {
                new URL(url);
                return url;
            } catch {
                return null;
            }
        }
    }
};

// --- Interaction (Likes/Reactions) Logic ---

// Get all interaction data from localStorage
function getInteractionData() {
    return JSON.parse(localStorage.getItem('videoInteractions')) || {};
}

// Save all interaction data to localStorage
function saveInteractionData(data) {
    localStorage.setItem('videoInteractions', JSON.stringify(data));
}

// Get all comment data from localStorage
function getCommentData() {
    return JSON.parse(localStorage.getItem('videoComments')) || {};
}

// Save all comment data to localStorage
function saveCommentData(data) {
    localStorage.setItem('videoComments', JSON.stringify(data));
}



// --- UI Creation ---

// Initialize the app
document.addEventListener('DOMContentLoaded', async function() {
    try {
        const response = await fetch('videos.json');
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        videoDatabase = await response.json();
        loadVideos();
        setupSearchEvents();
        setupLoadMoreButton();
        setupThemeToggle();
    } catch (error) {
        console.error("Could not load video database:", error);
        const videoGrid = document.getElementById('videoGrid');
        videoGrid.innerHTML = `<div class="no-results">Failed to load videos. Please check the console for errors.</div>`;
    }
});

function setupLoadMoreButton() {
    const loadMoreBtn = document.getElementById('loadMoreBtn');
    loadMoreBtn.addEventListener('click', displayMoreVideos);
}

// Setup theme toggle functionality
function setupThemeToggle() {
    const themeToggle = document.getElementById('themeToggle');
    const body = document.body;

    // Apply the saved theme on page load
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme === 'light') {
        body.classList.add('light-theme');
        themeToggle.textContent = '☀️';
    }

    themeToggle.addEventListener('click', () => {
        body.classList.toggle('light-theme');
        if (body.classList.contains('light-theme')) {
            themeToggle.textContent = '☀️';
            localStorage.setItem('theme', 'light');
        } else {
            themeToggle.textContent = '🌙';
            localStorage.removeItem('theme');
        }
    });
}

// Setup search functionality
function setupSearchEvents() {
    const searchInput = document.getElementById('searchInput');
    searchInput.addEventListener('keypress', function(e) {
        if (e.key === 'Enter') {
            performSearch();
        }
    });

    // Real-time search as user types (debounced)
    let searchTimeout;
    searchInput.addEventListener('input', function() {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => {
            performSearch();
        }, 300);
    });
}

// Load and display videos
function loadVideos() {
    const videoGrid = document.getElementById('videoGrid');    
    
    // Filter videos and store them in the global list
    let filteredVideos = videoDatabase.filter(video => {
        const matchesCategory = currentFilter === 'all' || 
                              video.category === currentFilter ||
                              (video.videoUrl && video.videoUrl.toLowerCase().includes(currentFilter));
        
        const matchesSearch = currentSearchTerm === '' || 
                            video.title.toLowerCase().includes(currentSearchTerm.toLowerCase());
        
        if (currentFilter === 'generic' && video.videoUrl && !Object.keys(providerConfigs).some(p => video.videoUrl.includes(p) && p !== 'generic')) {
            return matchesSearch;
        }
        return matchesCategory && matchesSearch;
    });
    currentVideoList = filteredVideos;

    // Reset and clear grid
    videosDisplayedCount = 0;
    videoGrid.innerHTML = '';

    // Display the first batch of videos
    displayMoreVideos();
}

// Function to display the next batch of videos
function displayMoreVideos() {
    const videoGrid = document.getElementById('videoGrid');
    const noResults = document.getElementById('noResults');
    const loadMoreBtn = document.getElementById('loadMoreBtn');

    const videosToDisplay = currentVideoList.slice(videosDisplayedCount, videosDisplayedCount + VIDEOS_PER_PAGE);

    if (videosDisplayedCount === 0 && videosToDisplay.length === 0) {
        noResults.style.display = 'block';
        loadMoreBtn.style.display = 'none';
    } else {
        noResults.style.display = 'none';
    }

    videosToDisplay.forEach(video => {
        videoGrid.appendChild(createVideoCard(video));
    });

    videosDisplayedCount += videosToDisplay.length;

    // Show or hide the "Load More" button
    if (videosDisplayedCount < currentVideoList.length) {
        loadMoreBtn.style.display = 'block';
    } else {
        loadMoreBtn.style.display = 'none';
    }
}

// Create a video card element
function createVideoCard(video) {
    const card = document.createElement('div');
    card.className = 'video-card';
    card.onclick = () => watchVideo(video);

    let providerName = 'Generic';
    if (video.videoUrl) {
        for (const key in providerConfigs) {
            if (key !== 'generic' && video.videoUrl.includes(key)) {
                providerName = providerConfigs[key].name;
                break;
            }
        }
    } else {
        providerName = video.provider || 'Unknown';
    }

    card.innerHTML = `
        <div class="video-thumbnail">
            <img src="${video.thumbnailUrl}" alt="${video.title}" onerror="this.src='https://via.placeholder.com/320x180/1a1a1a/ffffff?text=Video+Thumbnail'">
            <div class="duration-badge">${video.duration}</div>
        </div>
        <div class="video-info">
            <div class="video-title">${video.title}</div>
            <div class="video-meta">
                <span>${video.views} views • ${formatDate(video.uploadDate)}</span>
                <span class="provider-badge">${providerName}</span>
            </div>
        </div>
    `;

    return card;
}

// Create a related video card element (smaller version)
function createRelatedVideoCard(video) {
    const card = document.createElement('div');
    card.className = 'related-video-card';
    card.onclick = () => watchVideo(video);

    let providerName = 'Generic';
    if (video.videoUrl) {
        for (const key in providerConfigs) {
            if (key !== 'generic' && video.videoUrl.includes(key)) {
                providerName = providerConfigs[key].name;
                break;
            }
        }
    } else {
        providerName = video.provider || 'Unknown';
    }

    card.innerHTML = `
        <div class="related-video-thumbnail">
            <img src="${video.thumbnailUrl}" alt="${video.title}" onerror="this.src='https://via.placeholder.com/168x94/1a1a1a/ffffff?text=Video'">
        </div>
        <div class="related-video-info">
            <div class="related-video-title">${video.title}</div>
            <div class="related-video-meta">
                <span>${video.views} views</span>
                <span class="provider-badge">${providerName}</span>
            </div>
        </div>
    `;

    return card;
}

// Load related videos onto the watch page
function loadRelatedVideos(currentVideo) {
    const relatedContainer = document.getElementById('relatedVideos');
    relatedContainer.innerHTML = '<h3>Up Next</h3>';

    // Find videos in the same category, excluding the current one
    let related = videoDatabase.filter(v => v.category === currentVideo.category && v.id !== currentVideo.id);

    // If not enough, fill with other recent videos
    if (related.length < 10) {
        const otherVideos = videoDatabase.filter(v => v.category !== currentVideo.category && v.id !== currentVideo.id)
                                          .sort((a, b) => new Date(b.uploadDate) - new Date(a.uploadDate));
        related.push(...otherVideos.slice(0, 10 - related.length));
    }

    // Take the top 15 related videos
    const videosToDisplay = related.slice(0, 15);

    videosToDisplay.forEach(video => {
        relatedContainer.appendChild(createRelatedVideoCard(video));
    });
}

// Format date for display
function formatDate(dateString) {
    if (!dateString) return 'some time ago';
    const date = new Date(dateString);
    const now = new Date();
    const diffTime = Math.abs(now - date);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays <= 1) return '1 day ago';
    if (diffDays < 30) return `${diffDays} days ago`;
    if (diffDays < 365) return `${Math.floor(diffDays / 30)} months ago`;
    return `${Math.floor(diffDays / 365)} years ago`;
}

// Filter videos by category
function filterByCategory(category) {
    currentFilter = category;
    
    // Update active tab
    document.querySelectorAll('.category-tab').forEach(tab => {
        tab.classList.remove('active');
    });
    // Use a more robust way to find the clicked button
    const clickedButton = Array.from(document.querySelectorAll('.category-tab')).find(tab => tab.textContent.toLowerCase().replace(' ', '-') === category.toLowerCase() || (category === 'all' && tab.textContent === 'All'));
    if (clickedButton) {
        clickedButton.classList.add('active');
    }
    
    loadVideos();
}

// Perform search
function performSearch() {
    const searchInput = document.getElementById('searchInput');
    currentSearchTerm = searchInput.value.trim();
    loadVideos();
}

// Watch video function - updated to use direct embed URLs
function watchVideo(video) {
    const homepage = document.getElementById('homepage');
    const watchPage = document.getElementById('watchPage');
    const videoEmbed = document.getElementById('videoEmbed');
    const watchTitle = document.getElementById('watchTitle');
    const watchProvider = document.getElementById('watchProvider');
    const watchViews = document.getElementById('watchViews');
    const watchDate = document.getElementById('watchDate');
    const likeButton = document.getElementById('likeButton');
    const likeCount = document.getElementById('likeCount');
    const reactionButtons = document.querySelectorAll('.reaction-btn');

    if (!video.videoUrl) {
        console.error('Could not generate embed URL for video:', video);
        return;
    }

    videoEmbed.src = video.videoUrl;

    // Update video details
    const providerName = Object.keys(providerConfigs).find(p => video.videoUrl.includes(p) && p !== 'generic') || 'generic';
    const displayName = providerConfigs[providerName]?.name || 'Unknown';
    
    watchTitle.textContent = video.title;
    watchProvider.textContent = `Provider: ${displayName}`;
    watchViews.textContent = `${video.views} views`;
    watchDate.textContent = `Uploaded: ${formatDate(video.uploadDate)}`;

    // Show watch page
    homepage.style.display = 'none';
    watchPage.style.display = 'block';

    // Load related videos
    loadRelatedVideos(video);

    // --- Setup Comments ---
    const commentForm = document.getElementById('comment-form');
    const commentList = document.getElementById('comment-list');
    const commentCountHeader = document.getElementById('commentCount');

    function loadComments() {
        commentList.innerHTML = '';
        const allComments = getCommentData();
        const videoComments = allComments[video.id] || [];

        commentCountHeader.textContent = `${videoComments.length} Comment${videoComments.length !== 1 ? 's' : ''}`;

        if (videoComments.length > 0) {
            videoComments.forEach(comment => {
                const commentElement = document.createElement('div');
                commentElement.className = 'comment';
                
                const authorInitial = comment.author ? comment.author.charAt(0).toUpperCase() : 'A';

                commentElement.innerHTML = `
                    <div class="comment-avatar">${authorInitial}</div>
                    <div class="comment-body">
                        <div class="comment-author" style="font-weight: bold; margin-bottom: 4px;">${comment.author}</div>
                        <div class="comment-text">${comment.text}</div>
                    </div>
                `;
                commentList.appendChild(commentElement);
            });
        } else {
            commentList.innerHTML = '<p style="color: var(--text-secondary);">No comments yet. Be the first to comment!</p>';
        }
    }

    // Handle Comment Submission
    commentForm.onsubmit = (e) => {
        e.preventDefault();
        const authorInput = document.getElementById('comment-author');
        const textInput = document.getElementById('comment-text');

        const newComment = {
            author: authorInput.value.trim(),
            text: textInput.value.trim(),
            timestamp: new Date().toISOString()
        };

        if (!newComment.author || !newComment.text) {
            return; // Don't post empty comments
        }

        const allComments = getCommentData();
        if (!allComments[video.id]) {
            allComments[video.id] = [];
        }
        allComments[video.id].unshift(newComment); // Add to the beginning of the array

        saveCommentData(allComments);

        // Clear form and reload comments
        authorInput.value = '';
        textInput.value = '';
        loadComments();
    };

    loadComments(); // Initial load

    // --- Setup Likes and Reactions ---
    const interactions = getInteractionData();
    const videoInteractions = interactions[video.id] || { likes: 0, userLiked: false, reactions: {}, userReaction: null };

    // Update UI with current data
    function updateLikeDisplay() {
        likeCount.textContent = videoInteractions.likes;
        likeButton.classList.toggle('liked', videoInteractions.userLiked);
    }

    function updateReactionsDisplay() {
        reactionButtons.forEach(btn => {
            const reaction = btn.dataset.reaction;
            btn.classList.toggle('selected', videoInteractions.userReaction === reaction);
            const count = videoInteractions.reactions[reaction] || 0;
            // You could display reaction counts if you want, e.g., next to the emoji
        });
    }

    updateLikeDisplay();
    updateReactionsDisplay();

    // Handle Like Button Click
    likeButton.onclick = () => {
        if (videoInteractions.userLiked) {
            videoInteractions.likes--;
        } else {
            videoInteractions.likes++;
        }
        videoInteractions.userLiked = !videoInteractions.userLiked;
        
        interactions[video.id] = videoInteractions;
        saveInteractionData(interactions);
        updateLikeDisplay();
    };

    // Handle Reaction Button Click
    reactionButtons.forEach(btn => {
        btn.onclick = () => {
            const reaction = btn.dataset.reaction;
            const currentReaction = videoInteractions.userReaction;

            // If clicking the same reaction, un-react
            if (currentReaction === reaction) {
                videoInteractions.userReaction = null;
            } else {
                videoInteractions.userReaction = reaction;
            }

            interactions[video.id] = videoInteractions;
            saveInteractionData(interactions);
            updateReactionsDisplay();
        };
    });

    // Scroll to top
    window.scrollTo(0, 0);
}




// Show homepage
function showHomepage() {
    const homepage = document.getElementById('homepage');
    const watchPage = document.getElementById('watchPage');
    const videoEmbed = document.getElementById('videoEmbed');

    // Stop video by clearing src
    videoEmbed.src = '';

    // Show homepage
    homepage.style.display = 'block';
    watchPage.style.display = 'none';

    // Scroll to top
    window.scrollTo(0, 0);
}

// Utility function to detect provider from URL
function detectProvider(url) {
    for (let provider in providerConfigs) {
        const config = providerConfigs[provider];
        if (config.extractId(url)) {
            return provider;
        }
    }
    return null;
}

// Utility function to add new video (for admin use)
function addVideo(url, title, category = 'recent') {
    const provider = detectProvider(url);
    if (!provider) {
        console.error('Unsupported provider for URL:', url);
        return false;
    }

    const config = providerConfigs[provider];
    const videoId = config.extractId(url);
    
    if (!videoId) {
        console.error('Could not extract video ID from URL:', url);
        return false;
    }

    // Generate thumbnail URL based on provider
    let thumbnailUrl = `https://via.placeholder.com/320x180/1a1a1a/ffffff?text=${config.name}+Video`;
    if (provider === 'youtube') {
        thumbnailUrl = `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;
    }

    const newVideo = {
        id: videoDatabase.length + 1,
        title: title,
        provider: provider,
        videoId: videoId,
        thumbnailUrl: thumbnailUrl,
        duration: "0:00", // Would need to be fetched from API
        views: "0",
        uploadDate: new Date().toISOString().split('T')[0],
        category: category
    };

    videoDatabase.push(newVideo);
    console.log('Video added successfully:', newVideo);
    loadVideos(); // Refresh the display
    return true;
}

// Enhanced function to add videos using direct URLs (primary method)
function addVideoByURL(watchUrl, title, category = 'recent', customThumbnail = null) {
    // Try to detect provider and convert to embed URL
    const provider = detectProvider(watchUrl);
    let embedUrl, videoId;

    if (provider && providerConfigs[provider]) {
        // Use provider-specific conversion
        const config = providerConfigs[provider];
        videoId = config.extractId(watchUrl);
        embedUrl = videoId ? config.embedUrl(videoId) : null;
    }

    // If provider conversion fails, try direct URL embedding
    if (!embedUrl) {
        // Check if it's already an embed URL
        if (watchUrl.includes('/embed/') || watchUrl.includes('/embedframe/') || watchUrl.includes('player.')) {
            embedUrl = watchUrl;
            videoId = watchUrl;
            provider = 'direct';
        } else {
            // Try common embed URL patterns
            embedUrl = convertToEmbedURL(watchUrl);
            videoId = watchUrl;
            provider = 'direct';
        }
    }

    if (!embedUrl) {
        console.error('Could not create embed URL from:', watchUrl);
        return false;
    }

    const newVideo = {
        id: videoDatabase.length + 1,
        title: title,
        provider: provider || 'direct',
        videoId: videoId || watchUrl,
        embedUrl: embedUrl, // Store the embed URL directly
        originalUrl: watchUrl, // Keep original URL for reference
        thumbnailUrl: customThumbnail || generatePlaceholderThumbnail(provider || 'direct'),
        duration: "0:00",
        views: "0",
        uploadDate: new Date().toISOString().split('T')[0],
        category: category
    };

    videoDatabase.push(newVideo);
    console.log('Video added successfully:', newVideo);
    loadVideos();
    return true;
}

// Function to convert common watch URLs to embed URLs
function convertToEmbedURL(url) {
    // Common conversions for major platforms
    const conversions = [
        // XVideos
        { 
            pattern: /xvideos\.com\/video[\.\d]([a-zA-Z0-9]+)/,
            convert: (match) => `https://www.xvideos.com/${match[1]}`
        },
        // Pornhub
        {
            pattern: /pornhub\.com\/view_video\.php\?viewkey=([a-zA-Z0-9]+)/,
            convert: (match) => `https://www.pornhub.com/embed/${match[1]}`
        },
        // YouTube (fallback)
        {
            pattern: /youtube\.com\/watch\?v=([a-zA-Z0-9_-]+)/,
            convert: (match) => `https://www.youtube.com/embed/${match[1]}`
        },
        // If it already looks like an embed URL, use as-is
        {
            pattern: /(embed|player|embedframe)/,
            convert: () => url
        }
    ];

    for (let conversion of conversions) {
        const match = url.match(conversion.pattern);
        if (match) {
            return conversion.convert(match);
        }
    }

    // If no pattern matches, try the URL directly (might work for some sites)
    return url;
}

// Generate placeholder thumbnail based on provider
function generatePlaceholderThumbnail(provider) {
    const providerName = providerConfigs[provider]?.name || provider;
    return `https://via.placeholder.com/320x180/1a1a1a/ffffff?text=${encodeURIComponent(providerName)}+Video`;
}

// Function to add generic video from any site with iframe support
function addGenericVideo(url, title, category = 'recent', thumbnailUrl = null) {
    // Validate URL
    try {
        new URL(url);
    } catch {
        console.error('Invalid URL provided:', url);
        return false;
    }

    const newVideo = {
        id: videoDatabase.length + 1,
        title: title,
        provider: 'generic',
        videoId: url, // Store the full URL as videoId for generic
        thumbnailUrl: thumbnailUrl || `https://via.placeholder.com/320x180/1a1a1a/ffffff?text=External+Video`,
        duration: "0:00",
        views: "0",
        uploadDate: new Date().toISOString().split('T')[0],
        category: category
    };

    videoDatabase.push(newVideo);
    console.log('Generic video added successfully:', newVideo);
    loadVideos();
    return true;
}

// Function to create a new provider configuration
function addNewProvider(providerKey, config) {
    providerConfigs[providerKey] = {
        name: config.name,
        embedUrl: config.embedUrl,
        watchUrl: config.watchUrl,
        extractId: config.extractId
    };
    console.log(`New provider '${providerKey}' added successfully!`);
}