import { useState, useEffect, useCallback } from 'react';
import {
  FiBookOpen, FiPlus, FiEdit2, FiTrash2, FiSearch, FiRefreshCw,
  FiStar, FiCalendar, FiEye, FiEyeOff, FiAlertCircle, FiCheckCircle, FiExternalLink
} from 'react-icons/fi';
import API_BASE_URL from '../../utils/api';
import ProductImageUploader from './ProductImageUploader';
import { formatBlogDate } from '../../utils/blogUtils';
import './BlogManager.css';

function getTodayIsoDate() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function broadcastBlogSync() {
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel('prakrithi-blog-sync');
      ch.postMessage({ type: 'BLOG_UPDATED' });
      ch.close();
    } catch {
      // ignore broadcast errors
    }
  }
}

const createEmptyPost = () => ({
  title: '',
  excerpt: '',
  content: '',
  image: '',
  author: 'Prakrithi Origins',
  published_date: getTodayIsoDate(),
  is_featured: false,
  is_published: true,
});

export default function BlogManager() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'published' | 'draft' | 'featured'

  const [editingPost, setEditingPost] = useState(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const fetchPosts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE_URL}/blogs/`);
      if (!res.ok) throw new Error('Failed to fetch blog posts');
      const data = await res.json();
      setPosts(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('BlogManager fetch error:', err);
      setError('Unable to load news & articles. Please check your backend connection.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadInitial() {
      try {
        const res = await fetch(`${API_BASE_URL}/blogs/`);
        if (!res.ok) throw new Error('Failed to fetch blog posts');
        const data = await res.json();
        if (!cancelled) {
          setPosts(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error('BlogManager fetch error:', err);
        if (!cancelled) {
          setError('Unable to load news & articles. Please check your backend connection.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    loadInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleOpenNew = () => {
    setEditingPost(createEmptyPost());
    setIsNew(true);
    setFormError('');
  };

  const handleOpenEdit = (post) => {
    setEditingPost({
      id: post.id,
      title: post.title || '',
      excerpt: post.excerpt || '',
      content: post.content || '',
      image: post.image || '',
      author: post.author || 'Prakrithi Origins',
      published_date: post.published_date ? String(post.published_date).split('T')[0] : getTodayIsoDate(),
      is_featured: Boolean(post.is_featured),
      is_published: post.is_published !== undefined ? Boolean(post.is_published) : true,
    });
    setIsNew(false);
    setFormError('');
  };

  const handleCloseModal = () => {
    setEditingPost(null);
    setFormError('');
  };

  const handleSavePost = async (e) => {
    e.preventDefault();
    if (!editingPost.title.trim()) {
      setFormError('Please enter a news/article title.');
      return;
    }

    setSaving(true);
    setFormError('');

    const payload = {
      title: editingPost.title.trim(),
      excerpt: editingPost.excerpt.trim(),
      content: editingPost.content.trim(),
      image: editingPost.image || '',
      author: (editingPost.author || 'Prakrithi Origins').trim(),
      published_date: editingPost.published_date || getTodayIsoDate(),
      is_featured: Boolean(editingPost.is_featured),
      is_published: Boolean(editingPost.is_published),
    };

    try {
      const url = isNew
        ? `${API_BASE_URL}/blogs/`
        : `${API_BASE_URL}/blogs/${editingPost.id}/`;
      const method = isNew ? 'POST' : 'PUT';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = resData.title || resData.detail || 'Failed to save article.';
        throw new Error(Array.isArray(msg) ? msg[0] : msg);
      }

      handleCloseModal();
      await fetchPosts();
      broadcastBlogSync();
    } catch (err) {
      setFormError(err.message || 'Error saving news article.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublished = async (post) => {
    try {
      const res = await fetch(`${API_BASE_URL}/blogs/${post.id}/`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_published: !post.is_published }),
      });
      if (!res.ok) throw new Error('Failed to update publish status');
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, is_published: !p.is_published } : p))
      );
      broadcastBlogSync();
    } catch (err) {
      alert('Could not update status: ' + err.message);
    }
  };

  const handleToggleFeatured = async (post) => {
    const nextFeatured = !post.is_featured;
    try {
      const res = await fetch(`${API_BASE_URL}/blogs/${post.id}/`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_featured: nextFeatured }),
      });
      if (!res.ok) throw new Error('Failed to update featured article');
      setPosts((prev) =>
        prev.map((p) => {
          if (p.id === post.id) return { ...p, is_featured: nextFeatured };
          return nextFeatured ? { ...p, is_featured: false } : p;
        })
      );
      broadcastBlogSync();
    } catch (err) {
      alert('Could not update featured status: ' + err.message);
    }
  };

  const handleDeletePost = async (post) => {
    if (!window.confirm(`Delete article "${post.title}"?`)) return;
    try {
      const res = await fetch(`${API_BASE_URL}/blogs/${post.id}/`, {
        method: 'DELETE',
      });
      if (!res.ok && res.status !== 204) throw new Error('Failed to delete article');
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      broadcastBlogSync();
    } catch (err) {
      alert('Could not delete article: ' + err.message);
    }
  };

  const q = searchQuery.trim().toLowerCase();
  const filteredPosts = posts.filter((p) => {
    const matchesSearch =
      !q ||
      (p.title && p.title.toLowerCase().includes(q)) ||
      (p.excerpt && p.excerpt.toLowerCase().includes(q)) ||
      (p.content && p.content.toLowerCase().includes(q)) ||
      (p.author && p.author.toLowerCase().includes(q));

    if (!matchesSearch) return false;
    if (statusFilter === 'published') return p.is_published;
    if (statusFilter === 'draft') return !p.is_published;
    if (statusFilter === 'featured') return p.is_featured;
    return true;
  });

  const totalCount = posts.length;
  const publishedCount = posts.filter((p) => p.is_published).length;
  const featuredPost = posts.find((p) => p.is_featured);

  return (
    <div className="blog-manager">
      {/* Header */}
      <div className="bm-header">
        <div>
          <h2 className="bm-title">Blog &amp; News Articles</h2>
          <p className="bm-subtitle">
            Add, edit, upload images, and manage articles shown on the storefront News &amp; Articles page.
          </p>
        </div>
        <div className="bm-header-actions">
          <a
            href="/blog"
            target="_blank"
            rel="noopener noreferrer"
            className="bm-btn bm-btn--outline"
          >
            <FiExternalLink size={15} /> View Blog Page
          </a>
          <button type="button" className="bm-btn bm-btn--primary" onClick={handleOpenNew}>
            <FiPlus size={16} /> Add News / Article
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="bm-stats-grid">
        <div className="bm-stat-card">
          <div className="bm-stat-icon bm-stat-icon--total"><FiBookOpen size={20} /></div>
          <div>
            <div className="bm-stat-val">{totalCount}</div>
            <div className="bm-stat-lbl">Total Articles</div>
          </div>
        </div>
        <div className="bm-stat-card">
          <div className="bm-stat-icon bm-stat-icon--pub"><FiCheckCircle size={20} /></div>
          <div>
            <div className="bm-stat-val">{publishedCount}</div>
            <div className="bm-stat-lbl">Published Live</div>
          </div>
        </div>
        <div className="bm-stat-card">
          <div className="bm-stat-icon bm-stat-icon--feat"><FiStar size={20} /></div>
          <div>
            <div className="bm-stat-val" style={{ fontSize: '0.98rem' }}>
              {featuredPost ? (featuredPost.title.length > 26 ? featuredPost.title.slice(0, 26) + '...' : featuredPost.title) : 'None'}
            </div>
            <div className="bm-stat-lbl">Featured Banner</div>
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bm-controls-row">
        <div className="bm-search-wrap">
          <FiSearch className="bm-search-icon" size={16} />
          <input
            type="text"
            className="bm-search-input"
            placeholder="Search news by title, summary, or author..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="bm-clear-search"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
            >
              ×
            </button>
          )}
        </div>

        <div className="bm-filter-group">
          <select
            className="bm-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All Articles</option>
            <option value="published">Published Only</option>
            <option value="draft">Drafts Only</option>
            <option value="featured">Featured Only</option>
          </select>
          <button
            type="button"
            className="bm-btn bm-btn--outline"
            onClick={fetchPosts}
            title="Refresh articles"
          >
            <FiRefreshCw size={15} className={loading ? 'bm-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {/* Articles List */}
      {loading ? (
        <div className="bm-empty-state">
          <FiRefreshCw size={28} className="bm-spin" style={{ color: '#004E38' }} />
          <h3>Loading Articles...</h3>
        </div>
      ) : error ? (
        <div className="bm-empty-state bm-empty-state--error">
          <FiAlertCircle size={32} style={{ color: '#e11d48' }} />
          <h3>Error Loading Articles</h3>
          <p>{error}</p>
          <button type="button" className="bm-btn bm-btn--primary" onClick={fetchPosts}>
            Try Again
          </button>
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="bm-empty-state">
          <FiBookOpen size={32} style={{ color: '#6b7280' }} />
          <h3>{posts.length === 0 ? 'No Articles Yet' : 'No Matching Articles'}</h3>
          <p>
            {posts.length === 0
              ? 'Click "Add News / Article" to publish your first blog post.'
              : 'Try adjusting your search query or filter.'}
          </p>
          {posts.length === 0 && (
            <button type="button" className="bm-btn bm-btn--primary" onClick={handleOpenNew}>
              <FiPlus size={16} /> Add First Article
            </button>
          )}
        </div>
      ) : (
        <div className="bm-cards-grid">
          {filteredPosts.map((post) => (
            <div
              key={post.id}
              className={`bm-card ${post.is_featured ? 'bm-card--featured' : ''} ${!post.is_published ? 'bm-card--draft' : ''}`}
            >
              <div className="bm-card__media">
                {post.image ? (
                  <img src={post.image} alt={post.title} />
                ) : (
                  <div
                    className={`bm-card__media-placeholder ${!post.is_featured ? 'bm-card__media-placeholder--regular' : ''}`}
                  >
                    <span>🌿</span>
                    <span>{post.is_featured ? 'Featured Dark-Green Banner' : 'No Image Added'}</span>
                  </div>
                )}
                <div className="bm-card__badges">
                  {post.is_featured && (
                    <span className="bm-badge bm-badge--featured">
                      <FiStar size={11} /> Featured
                    </span>
                  )}
                  <span className={`bm-badge ${post.is_published ? 'bm-badge--published' : 'bm-badge--draft'}`}>
                    {post.is_published ? 'Published' : 'Draft'}
                  </span>
                </div>
              </div>

              <div className="bm-card__body">
                <div className="bm-card__meta">
                  <span className="bm-card__date">
                    <FiCalendar size={12} /> {formatBlogDate(post.published_date)}
                  </span>
                  <span>{post.author || 'Prakrithi Origins'}</span>
                </div>
                <h4 className="bm-card__title">{post.title}</h4>
                {post.excerpt && <p className="bm-card__excerpt">{post.excerpt}</p>}
              </div>

              <div className="bm-card__footer">
                <div className="bm-card__toggles">
                  <button
                    type="button"
                    className={`bm-pill-btn ${post.is_featured ? 'bm-pill-btn--active' : ''}`}
                    onClick={() => handleToggleFeatured(post)}
                    title={post.is_featured ? 'Remove from featured banner' : 'Set as featured banner'}
                  >
                    <FiStar size={12} /> {post.is_featured ? 'Featured' : 'Feature'}
                  </button>
                  <button
                    type="button"
                    className={`bm-pill-btn ${post.is_published ? 'bm-pill-btn--pub' : ''}`}
                    onClick={() => handleTogglePublished(post)}
                    title={post.is_published ? 'Hide from storefront' : 'Publish to storefront'}
                  >
                    {post.is_published ? <FiEye size={12} /> : <FiEyeOff size={12} />}
                    {post.is_published ? 'Live' : 'Hidden'}
                  </button>
                </div>

                <div className="bm-card__actions">
                  <button
                    type="button"
                    className="bm-action-btn bm-action-btn--edit"
                    onClick={() => handleOpenEdit(post)}
                  >
                    <FiEdit2 size={13} /> Edit
                  </button>
                  <button
                    type="button"
                    className="bm-action-btn bm-action-btn--delete"
                    onClick={() => handleDeletePost(post)}
                    title="Delete article"
                  >
                    <FiTrash2 size={13} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Modal */}
      {editingPost && (
        <div className="bm-modal-overlay" onClick={handleCloseModal}>
          <div className="bm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="bm-modal-header">
              <h3>{isNew ? 'Add News / Article' : 'Edit News / Article'}</h3>
              <button type="button" className="bm-modal-close" onClick={handleCloseModal}>
                ×
              </button>
            </div>

            <form onSubmit={handleSavePost}>
              <div className="bm-modal-body">
                {formError && (
                  <div className="bm-form-error">
                    <FiAlertCircle size={16} />
                    <span>{formError}</span>
                  </div>
                )}

                <ProductImageUploader
                  label="Article Image"
                  value={editingPost.image}
                  onChange={(img) => setEditingPost((prev) => ({ ...prev, image: img }))}
                  maxWidth={1200}
                  maxHeight={800}
                  quality={0.85}
                  helperText="Upload an image from your device (JPG, PNG, WEBP) or enter an image URL. Optional for Featured Banner."
                />

                <div className="bm-form-group">
                  <label className="bm-label">Title *</label>
                  <input
                    type="text"
                    className="bm-input"
                    placeholder="e.g. Turmeric For Inflammation: Benefits, supplements & how to take it"
                    value={editingPost.title}
                    onChange={(e) => setEditingPost((prev) => ({ ...prev, title: e.target.value }))}
                    required
                  />
                </div>

                <div className="bm-form-row">
                  <div className="bm-form-group">
                    <label className="bm-label">Published Date</label>
                    <input
                      type="date"
                      className="bm-input"
                      value={editingPost.published_date}
                      onChange={(e) =>
                        setEditingPost((prev) => ({ ...prev, published_date: e.target.value }))
                      }
                    />
                  </div>
                  <div className="bm-form-group">
                    <label className="bm-label">Author</label>
                    <input
                      type="text"
                      className="bm-input"
                      placeholder="Prakrithi Origins"
                      value={editingPost.author}
                      onChange={(e) =>
                        setEditingPost((prev) => ({ ...prev, author: e.target.value }))
                      }
                    />
                  </div>
                </div>

                <div className="bm-form-group">
                  <label className="bm-label">Short Summary / Excerpt</label>
                  <textarea
                    className="bm-textarea"
                    rows={3}
                    placeholder="Brief description shown on the News & Articles card..."
                    value={editingPost.excerpt}
                    onChange={(e) => setEditingPost((prev) => ({ ...prev, excerpt: e.target.value }))}
                  />
                </div>

                <div className="bm-form-group">
                  <label className="bm-label">
                    Full Article Content <span style={{ fontWeight: 400, color: '#6b7280' }}>(Use ## Heading for subheadings)</span>
                  </label>
                  <textarea
                    className="bm-textarea"
                    rows={6}
                    placeholder="Write the full news or article story here..."
                    value={editingPost.content}
                    onChange={(e) => setEditingPost((prev) => ({ ...prev, content: e.target.value }))}
                  />
                </div>

                <div className="bm-checkbox-row">
                  <label className="bm-checkbox-label">
                    <input
                      type="checkbox"
                      checked={editingPost.is_featured}
                      onChange={(e) =>
                        setEditingPost((prev) => ({ ...prev, is_featured: e.target.checked }))
                      }
                    />
                    <span>Feature in Top Green Banner</span>
                  </label>

                  <label className="bm-checkbox-label">
                    <input
                      type="checkbox"
                      checked={editingPost.is_published}
                      onChange={(e) =>
                        setEditingPost((prev) => ({ ...prev, is_published: e.target.checked }))
                      }
                    />
                    <span>Published (Visible on Blog page)</span>
                  </label>
                </div>
              </div>

              <div className="bm-modal-footer">
                <button
                  type="button"
                  className="bm-btn bm-btn--outline"
                  onClick={handleCloseModal}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="bm-btn bm-btn--primary" disabled={saving}>
                  {saving ? 'Saving...' : isNew ? 'Publish Article' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
