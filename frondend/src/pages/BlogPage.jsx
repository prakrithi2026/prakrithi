import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiCalendar, FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { useSiteConfig } from '../context/SiteConfigContext';
import API_BASE_URL from '../utils/api';
import Navbar from '../components/storefront/Navbar';
import Footer from '../components/storefront/Footer';
import CartModal from '../components/storefront/CartModal';
import AnnouncementBar from '../components/storefront/AnnouncementBar';
import { formatBlogDate } from '../utils/blogUtils';
import './BlogPage.css';

const POSTS_PER_PAGE = 6;

export default function BlogPage() {
  const { config } = useSiteConfig();
  const { theme, navbar } = config;

  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    document.title = `News & Articles - ${navbar?.brandName || 'Prakrithi'}`;
    window.scrollTo(0, 0);
  }, [navbar?.brandName]);

  useEffect(() => {
    let isCancelled = false;

    async function fetchBlogs() {
      setLoading(true);
      setError('');
      try {
        const res = await fetch(`${API_BASE_URL}/blogs/?published=true`);
        if (!res.ok) throw new Error('Failed to load articles');
        const data = await res.json();
        if (!isCancelled) {
          setPosts(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error('Error fetching blog posts:', err);
        if (!isCancelled) {
          setError('Unable to load news & articles right now.');
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    fetchBlogs();

    let channel = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('prakrithi-blog-sync');
      channel.onmessage = () => fetchBlogs();
    }

    return () => {
      isCancelled = true;
      channel?.close();
    };
  }, []);

  const featuredPost = posts.find((p) => p.is_featured) || null;
  const gridPosts = featuredPost
    ? posts.filter((p) => p.id !== featuredPost.id)
    : posts;

  const totalPages = Math.max(1, Math.ceil(gridPosts.length / POSTS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * POSTS_PER_PAGE;
  const visiblePosts = gridPosts.slice(startIdx, startIdx + POSTS_PER_PAGE);

  const handlePageChange = (newPage) => {
    if (newPage < 1 || newPage > totalPages) return;
    setCurrentPage(newPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const themeStyle = {
    '--primary': theme?.primaryColor || '#004E38',
    '--bg': theme?.backgroundColor || '#FFFFFF',
    '--text': theme?.textColor || '#333333',
    '--heading': theme?.headingColor || '#004E38',
    fontFamily: theme?.fontFamily,
  };

  return (
    <div className="storefront" style={themeStyle}>
      <AnnouncementBar />
      <Navbar />

      <main className="blog-page">
        <div
          className="blog-hero-header"
          style={{ backgroundColor: '#F5F5D9' }}
        >
          <div className="storefront-container">
            <h1 style={{ color: theme?.headingColor || '#004E38' }}>
              News &amp; Articles
            </h1>
          </div>
        </div>

        <div className="blog-content-wrap">
          {loading ? (
            <>
              <div className="blog-skeleton-box blog-skeleton-box--featured" />
              <div className="blog-loading-grid">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="blog-skeleton-card">
                    <div className="blog-skeleton-box blog-skeleton-box--img" />
                    <div className="blog-skeleton-box blog-skeleton-box--title" />
                    <div className="blog-skeleton-box blog-skeleton-box--line" />
                  </div>
                ))}
              </div>
            </>
          ) : error ? (
            <div className="blog-empty">
              <h3>News &amp; Articles</h3>
              <p>{error}</p>
            </div>
          ) : posts.length === 0 ? (
            <div className="blog-empty">
              <h3>No Articles Yet</h3>
              <p>Check back soon for new stories, wellness tips, and updates.</p>
            </div>
          ) : (
            <>
              {featuredPost && (
                <Link
                  to={`/blog/${featuredPost.id}`}
                  className="blog-featured-card"
                  style={{ backgroundColor: theme?.primaryColor || '#004E38' }}
                >
                  <div className="blog-featured-card__body">
                    <h2 className="blog-featured-card__title">
                      {featuredPost.title}
                    </h2>
                    {featuredPost.excerpt && (
                      <p className="blog-featured-card__excerpt">
                        {featuredPost.excerpt}
                      </p>
                    )}
                    <div className="blog-featured-card__meta">
                      <FiCalendar size={14} aria-hidden="true" />
                      <span>{formatBlogDate(featuredPost.published_date)}</span>
                    </div>
                  </div>
                  {featuredPost.image && (
                    <div className="blog-featured-card__image-wrap">
                      <img
                        src={featuredPost.image}
                        alt={featuredPost.title}
                        className="blog-featured-card__image"
                      />
                    </div>
                  )}
                </Link>
              )}

              {visiblePosts.length > 0 && (
                <div className="blog-grid">
                  {visiblePosts.map((post) => (
                    <Link
                      key={post.id}
                      to={`/blog/${post.id}`}
                      className={`blog-card ${!post.image ? 'blog-card--no-image' : ''}`}
                    >
                      {post.image && (
                        <div className="blog-card__img-wrap">
                          <img
                            src={post.image}
                            alt={post.title}
                            className="blog-card__img"
                            loading="lazy"
                          />
                        </div>
                      )}
                      <h3
                        className="blog-card__title"
                        style={{ color: theme?.headingColor || '#004E38' }}
                      >
                        {post.title}
                      </h3>
                      {post.excerpt && (
                        <p className="blog-card__excerpt">{post.excerpt}</p>
                      )}
                      <div className="blog-card__date">
                        <FiCalendar size={13} aria-hidden="true" />
                        <span>{formatBlogDate(post.published_date)}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}

              {gridPosts.length > 0 && (
                <div className="blog-pagination">
                  <div className="blog-pagination__box">
                    <button
                      type="button"
                      className="blog-pagination__btn"
                      onClick={() => handlePageChange(safePage - 1)}
                      disabled={safePage <= 1}
                      aria-label="Previous page"
                    >
                      <FiChevronLeft size={15} />
                    </button>
                    <span className="blog-pagination__info">
                      {safePage}/{totalPages}
                    </span>
                    <button
                      type="button"
                      className="blog-pagination__btn"
                      onClick={() => handlePageChange(safePage + 1)}
                      disabled={safePage >= totalPages}
                      aria-label="Next page"
                    >
                      <FiChevronRight size={15} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </main>

      <Footer />
      <CartModal />
    </div>
  );
}
