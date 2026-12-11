import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { FiArrowLeft, FiCalendar, FiUser, FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { useSiteConfig } from '../context/SiteConfigContext';
import API_BASE_URL from '../utils/api';
import Navbar from '../components/storefront/Navbar';
import Footer from '../components/storefront/Footer';
import CartModal from '../components/storefront/CartModal';
import AnnouncementBar from '../components/storefront/AnnouncementBar';
import { formatBlogDate } from '../utils/blogUtils';
import './BlogPage.css';
import './BlogDetailPage.css';

const RELATED_PER_PAGE = 3;

export default function BlogDetailPage() {
  const { id } = useParams();
  const { config } = useSiteConfig();
  const { theme, navbar } = config;

  const [post, setPost] = useState(null);
  const [relatedPosts, setRelatedPosts] = useState([]);
  const [relatedPage, setRelatedPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  useEffect(() => {
    let isCancelled = false;

    async function fetchDetail() {
      setLoading(true);
      setNotFound(false);
      try {
        const [detailRes, listRes] = await Promise.all([
          fetch(`${API_BASE_URL}/blogs/${id}/`),
          fetch(`${API_BASE_URL}/blogs/?published=true`).catch(() => null),
        ]);

        if (!detailRes.ok) {
          if (!isCancelled) setNotFound(true);
          return;
        }

        const detailData = await detailRes.json();
        const listData = listRes && listRes.ok ? await listRes.json().catch(() => []) : [];

        if (!isCancelled) {
          setPost(detailData);
          setRelatedPage(1);
          document.title = `${detailData.title} - ${navbar?.brandName || 'Prakrithi'}`;
          if (Array.isArray(listData)) {
            setRelatedPosts(listData.filter((p) => String(p.id) !== String(id)));
          }
        }
      } catch (err) {
        console.error('Error loading blog article:', err);
        if (!isCancelled) setNotFound(true);
      } finally {
        if (!isCancelled) setLoading(false);
      }
    }

    fetchDetail();
    return () => {
      isCancelled = true;
    };
  }, [id, navbar?.brandName]);

  const totalRelatedPages = Math.max(1, Math.ceil(relatedPosts.length / RELATED_PER_PAGE));
  const safeRelatedPage = Math.min(relatedPage, totalRelatedPages);
  const visibleRelatedPosts = relatedPosts.slice(
    (safeRelatedPage - 1) * RELATED_PER_PAGE,
    safeRelatedPage * RELATED_PER_PAGE
  );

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

      <main className="blog-detail-page">
        {loading ? (
          <div className="blog-detail-container" style={{ paddingTop: '60px' }}>
            <div className="blog-skeleton-box blog-skeleton-box--featured" />
            <div className="blog-skeleton-box blog-skeleton-box--title" style={{ marginBottom: '12px' }} />
            <div className="blog-skeleton-box blog-skeleton-box--line" />
          </div>
        ) : notFound || !post ? (
          <div className="blog-empty" style={{ paddingTop: '80px' }}>
            <h3>Article Not Found</h3>
            <p style={{ marginBottom: '20px' }}>The news or article you are looking for could not be found.</p>
            <Link to="/blog" className="blog-detail-back">
              <FiArrowLeft size={16} /> Back to News &amp; Articles
            </Link>
          </div>
        ) : (
          <>
            <div
              className="blog-detail-banner"
              style={{ backgroundColor: '#F5F5D9' }}
            >
              <div className="storefront-container">
                <Link to="/blog" className="blog-detail-back">
                  <FiArrowLeft size={15} /> Back to News &amp; Articles
                </Link>
                <h1
                  className="blog-detail-title"
                  style={{ color: theme?.headingColor || '#004E38' }}
                >
                  {post.title}
                </h1>
                <div className="blog-detail-meta">
                  <span className="blog-detail-meta-item">
                    <FiCalendar size={14} />
                    {formatBlogDate(post.published_date)}
                  </span>
                  {post.author && (
                    <span className="blog-detail-meta-item">
                      <FiUser size={14} />
                      {post.author}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <article className="blog-detail-container">
              {post.image && (
                <div className="blog-detail-hero-img-wrap">
                  <img
                    src={post.image}
                    alt={post.title}
                    className="blog-detail-hero-img"
                  />
                </div>
              )}

              {post.excerpt && (
                <p className="blog-detail-excerpt">{post.excerpt}</p>
              )}

              <div className="blog-detail-body">
                {(post.content || '').trim() ? (
                  post.content.split('\n').map((line, i) => {
                    const trimmed = line.trim();
                    if (!trimmed) return null;
                    if (trimmed.startsWith('## ')) {
                      return (
                        <h2 key={i} style={{ color: theme?.headingColor || '#004E38' }}>
                          {trimmed.replace(/^##\s+/, '')}
                        </h2>
                      );
                    }
                    return <p key={i}>{trimmed}</p>;
                  })
                ) : (
                  post.excerpt && <p>{post.excerpt}</p>
                )}
              </div>
            </article>

            {relatedPosts.length > 0 && (
              <section className="blog-detail-related">
                <h2 className="blog-detail-related__heading">More News &amp; Articles</h2>
                <div className="blog-detail-related__grid">
                  {visibleRelatedPosts.map((rel) => (
                    <Link
                      key={rel.id}
                      to={`/blog/${rel.id}`}
                      className={`blog-card ${!rel.image ? 'blog-card--no-image' : ''}`}
                    >
                      {rel.image && (
                        <div className="blog-card__img-wrap">
                          <img
                            src={rel.image}
                            alt={rel.title}
                            className="blog-card__img"
                            loading="lazy"
                          />
                        </div>
                      )}
                      <h3 className="blog-card__title">{rel.title}</h3>
                      {rel.excerpt && <p className="blog-card__excerpt">{rel.excerpt}</p>}
                      <div className="blog-card__date">
                        <FiCalendar size={13} />
                        <span>{formatBlogDate(rel.published_date)}</span>
                      </div>
                    </Link>
                  ))}
                </div>
                <div className="blog-pagination blog-detail-related__pagination">
                  <div className="blog-pagination__box">
                    <button
                      type="button"
                      className="blog-pagination__btn"
                      onClick={() => setRelatedPage((p) => Math.max(1, p - 1))}
                      disabled={safeRelatedPage <= 1}
                      aria-label="Previous articles"
                    >
                      <FiChevronLeft size={15} />
                    </button>
                    <span className="blog-pagination__info">
                      {safeRelatedPage}/{totalRelatedPages}
                    </span>
                    <button
                      type="button"
                      className="blog-pagination__btn"
                      onClick={() => setRelatedPage((p) => Math.min(totalRelatedPages, p + 1))}
                      disabled={safeRelatedPage >= totalRelatedPages}
                      aria-label="Next articles"
                    >
                      <FiChevronRight size={15} />
                    </button>
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </main>

      <Footer />
      <CartModal />
    </div>
  );
}
