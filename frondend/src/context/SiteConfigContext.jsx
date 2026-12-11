import { createContext, useContext, useCallback, useMemo, useState, useEffect, useRef } from 'react';
import defaultConfig from '../data/defaultConfig';
import API_BASE_URL from '../utils/api';
import { getStoredConfig, setStoredConfig, getInitialLocalConfig, saveLocalConfig } from '../utils/storage';

const SiteConfigContext = createContext(null);

// Deep-merge defaults so new config keys always have fallback values
function deepMerge(defaults, overrides) {
  if (!overrides || typeof overrides !== 'object') return { ...defaults };
  const result = { ...defaults };
  for (const key of Object.keys(overrides)) {
    if (
      overrides[key] !== null &&
      typeof overrides[key] === 'object' &&
      !Array.isArray(overrides[key]) &&
      typeof defaults[key] === 'object' &&
      defaults[key] !== null &&
      !Array.isArray(defaults[key])
    ) {
      result[key] = deepMerge(defaults[key], overrides[key]);
    } else if (overrides[key] !== undefined && overrides[key] !== null) {
      result[key] = overrides[key];
    }
  }
  return result;
}

function normalizeColors(cfg) {
  if (!cfg || typeof cfg !== 'object') return cfg;
  if (cfg.announcement) {
    const bg = cfg.announcement.bgColor;
    if (!bg || (typeof bg === 'string' && (bg.toUpperCase() === '#00472A' || bg.toUpperCase() === '#083B2E' || bg.toUpperCase() === '#00433D'))) {
      cfg.announcement.bgColor = '#004E38';
    }
  }
  if (cfg.navbar) {
    const txt = cfg.navbar.textColor;
    if (!txt || (typeof txt === 'string' && (txt.toUpperCase() === '#012B28' || txt.toUpperCase() === '#00472A' || txt.toUpperCase() === '#00433D'))) {
      cfg.navbar.textColor = '#004E38';
    }
    if (Array.isArray(cfg.navbar.items)) {
      cfg.navbar.items.forEach(item => {
        if (item.badge === '10% OFF') {
          item.badge = '10% OFF*';
        }
        if (item.id === 'sale' || (item.badge && item.badge.includes('10% OFF'))) {
          if (!item.badgeColor || item.badgeColor.toUpperCase() === '#C5F1A9' || item.badgeColor.toUpperCase() === '#00472A' || item.badgeColor.toUpperCase() === '#00433D') {
            item.badgeColor = '#004E38';
          }
          if (!item.badgeTextColor || item.badgeTextColor.toUpperCase() === '#004E38' || item.badgeTextColor.toUpperCase() === '#012B28' || item.badgeTextColor.toUpperCase() === '#00472A' || item.badgeTextColor.toUpperCase() === '#00433D') {
            item.badgeTextColor = '#FFFFFF';
          }
        }
        if (item.badgeTextColor && (item.badgeTextColor.toUpperCase() === '#012B28' || item.badgeTextColor.toUpperCase() === '#00472A' || item.badgeTextColor.toUpperCase() === '#00433D')) {
          item.badgeTextColor = '#004E38';
        }
        if (item.badgeColor && (item.badgeColor.toUpperCase() === '#00472A' || item.badgeColor.toUpperCase() === '#00433D')) {
          item.badgeColor = '#004E38';
        }
      });
    }
  }
  if (cfg.hero) {
    if (cfg.hero.textColor && (cfg.hero.textColor.toUpperCase() === '#00472A' || cfg.hero.textColor.toUpperCase() === '#00433D')) {
      cfg.hero.textColor = '#004E38';
    }
    if (cfg.hero.ctaBgColor && (cfg.hero.ctaBgColor.toUpperCase() === '#00472A' || cfg.hero.ctaBgColor.toUpperCase() === '#00433D')) {
      cfg.hero.ctaBgColor = '#004E38';
    }
  }
  if (cfg.theme) {
    if (cfg.theme.primaryColor && (cfg.theme.primaryColor.toUpperCase() === '#00472A' || cfg.theme.primaryColor.toUpperCase() === '#00433D')) {
      cfg.theme.primaryColor = '#004E38';
    }
    if (cfg.theme.headingColor && (cfg.theme.headingColor.toUpperCase() === '#012B28' || cfg.theme.headingColor.toUpperCase() === '#00472A' || cfg.theme.headingColor.toUpperCase() === '#00433D')) {
      cfg.theme.headingColor = '#004E38';
    }
  }
  if (Array.isArray(cfg.products)) {
    cfg.products.forEach(p => {
      if (p.badgeColor && (p.badgeColor.toUpperCase() === '#C5F1A9' || p.badgeColor.toUpperCase() === '#00472A' || p.badgeColor.toUpperCase() === '#00433D')) {
        p.badgeColor = '#004E38';
      }
      if (p.badgeTextColor && (p.badgeTextColor.toUpperCase() === '#004E38' || p.badgeTextColor.toUpperCase() === '#012B28' || p.badgeTextColor.toUpperCase() === '#00472A' || p.badgeTextColor.toUpperCase() === '#00433D')) {
        p.badgeTextColor = '#FFFFFF';
      }
    });
  }
  if (cfg.press && Array.isArray(cfg.press.logos) && Array.isArray(defaultConfig.press?.logos)) {
    cfg.press.logos = cfg.press.logos.map((logo, i) => {
      const defLogo = defaultConfig.press.logos[i];
      if (logo && typeof logo.image === 'string' && (logo.image.includes('IzAwNDcyQ') || logo.image.includes('IzAwNDMzRA')) && defLogo?.image) {
        return { ...logo, image: defLogo.image };
      }
      return logo;
    });
  }
  return cfg;
}

function normalizeSections(cfg) {
  if (!cfg || !Array.isArray(cfg.sections)) return cfg;

  // 1. Canonicalize legacy shopByConcern to shopByCategory and remove duplicates
  let hasShopByCategory = false;
  const cleaned = [];

  for (const s of cfg.sections) {
    if (!s || !s.id) continue;
    let secId = s.id;
    let secLabel = s.label;

    if (secId === 'shopByConcern' || secId === 'shopByCategory') {
      if (hasShopByCategory) {
        // Skip duplicate category section
        continue;
      }
      hasShopByCategory = true;
      secId = 'shopByCategory';
      secLabel = 'Shop by Category';
    }

    if (cleaned.some((existing) => existing.id === secId)) {
      continue;
    }

    cleaned.push({
      ...s,
      id: secId,
      label: secLabel,
    });
  }

  // 2. Ensure all core sections from defaultConfig are present
  const existingIds = new Set(cleaned.map((s) => s.id));
  (defaultConfig.sections || []).forEach((defSec) => {
    if (!existingIds.has(defSec.id)) {
      cleaned.push({ ...defSec });
      existingIds.add(defSec.id);
    }
  });

  // 3. Ensure Shop by Product comes first (order 0), then Shop by Category immediately after (order 1)
  const prodSec = cleaned.find((s) => s.id === 'shopByProduct');
  const catSec = cleaned.find((s) => s.id === 'shopByCategory');
  if (prodSec && catSec && (prodSec.order !== 0 || catSec.order !== 1)) {
    prodSec.order = 0;
    catSec.order = 1;
    cleaned.forEach((s) => {
      if (s.id !== 'shopByProduct' && s.id !== 'shopByCategory' && s.order <= 1) {
        s.order = s.order + 2;
      }
    });
  }

  // 4. Sort and re-index orders to 0, 1, 2, ...
  cleaned.sort((a, b) => a.order - b.order);
  cleaned.forEach((s, idx) => {
    s.order = idx;
  });

  cfg.sections = cleaned;
  return cfg;
}

function normalizeNavbar(cfg) {
  if (!cfg || !cfg.navbar || !Array.isArray(cfg.navbar.items)) return cfg;
  cfg.navbar = {
    ...cfg.navbar,
    items: cfg.navbar.items.map((item) => {
      if (!item) return item;
      const isAccountItem =
        item.id === 'account' ||
        (item.label && item.label.toLowerCase().includes('account'));
      if (!isAccountItem) return item;
      const ddItems = Array.isArray(item.dropdownItems) ? [...item.dropdownItems] : [];
      const hasBlog = ddItems.some(
        (dd) =>
          dd &&
          ((dd.label && dd.label.trim().toLowerCase() === 'blog') ||
            dd.href === '/blog')
      );
      if (!hasBlog) {
        ddItems.push({ href: '/blog', label: 'Blog' });
      }
      return {
        ...item,
        hasDropdown: true,
        dropdownItems: ddItems,
      };
    }),
  };
  return cfg;
}

function getInitialConfig() {
  let base = { ...defaultConfig };
  try {
    const cached = getInitialLocalConfig();
    if (cached && typeof cached === 'object') {
      base = deepMerge(defaultConfig, cached);
    }
  } catch (e) {
    console.warn('Failed to parse cached site configuration', e);
  }
  if (!Array.isArray(base.products) || base.products.length === 0) {
    base.products = defaultConfig.products || [];
  }
  if (!Array.isArray(base.categories) || base.categories.length === 0) {
    base.categories = defaultConfig.categories || [
      { id: 'all', label: 'All' },
      { id: 'spices', label: 'Spices' },
      { id: 'snacks', label: 'Snacks' },
      { id: 'honey', label: 'Honey' },
      { id: 'whole-grains', label: 'Whole Grains' },
    ];
  }
  if (!Array.isArray(base.sections)) {
    base.sections = defaultConfig.sections || [];
  }
  // Ensure delivery steps have valid image fallback and all default steps are preserved
  if (base.delivery && Array.isArray(defaultConfig.delivery?.steps)) {
    const rawSteps = Array.isArray(base.delivery.steps) ? base.delivery.steps : [];
    base.delivery.steps = defaultConfig.delivery.steps.map((defStep, i) => {
      const rawStep = rawSteps[i] || {};
      return {
        ...defStep,
        ...rawStep,
        image: rawStep.image || defStep.image || '',
        label: rawStep.label || defStep.label || '',
      };
    });
    if (rawSteps.length > defaultConfig.delivery.steps.length) {
      base.delivery.steps.push(...rawSteps.slice(defaultConfig.delivery.steps.length));
    }
  }
  // Ensure press logos have valid image fallback
  if (base.press && Array.isArray(base.press.logos) && Array.isArray(defaultConfig.press?.logos)) {
    base.press.logos = base.press.logos.map((logo, i) => {
      const defLogo = defaultConfig.press.logos[i];
      return {
        ...defLogo,
        ...logo,
        image: logo.image || defLogo?.image || ''
      };
    });
  }
  // Ensure reviewsSection has valid image fallback
  if (base.reviewsSection && (!base.reviewsSection.image || base.reviewsSection.image === '/images/rating.png' || (typeof base.reviewsSection.image === 'string' && base.reviewsSection.image.startsWith('data:image/webp;base64,UklGRsgMAAB')))) {
    base.reviewsSection = {
      ...base.reviewsSection,
      image: defaultConfig.reviewsSection?.image || ''
    };
  }
  // Ensure ourStory has high clarity image fallback
  if (!base.ourStory) {
    base.ourStory = { ...(defaultConfig.ourStory || {}) };
  } else if (
    base.ourStory.image === '/images/our-story.png' ||
    (typeof base.ourStory.image === 'string' && base.ourStory.image.includes('images.unsplash.com') && base.ourStory.image.includes('w=800'))
  ) {
    base.ourStory.image = defaultConfig.ourStory?.image || 'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?auto=format&fit=crop&q=95&w=1800';
  }
  if (base.hero) {
    const rawDesktop = (Array.isArray(base.hero.images)
      ? base.hero.images
      : (base.hero.bgImage ? [base.hero.bgImage] : [])
    ).filter((img) => typeof img === 'string' && !img.includes('photo-1596040033229-a9821ebd058d'));

    const rawMobile = (Array.isArray(base.hero.mobileImages)
      ? base.hero.mobileImages
      : []
    ).filter((img) => typeof img === 'string' && !img.includes('photo-1596040033229-a9821ebd058d'));

    const finalDesktop = rawDesktop.length > 0 ? rawDesktop : (defaultConfig.hero?.images || []);
    const finalMobile = rawMobile.length > 0 ? rawMobile : (defaultConfig.hero?.mobileImages || []);

    base.hero = {
      ...base.hero,
      images: finalDesktop,
      mobileImages: finalMobile,
      productLinks: Array.isArray(base.hero.productLinks) && base.hero.productLinks.length > 0
        ? base.hero.productLinks
        : (defaultConfig.hero?.productLinks || []),
      categoryLinks: Array.isArray(base.hero.categoryLinks) && base.hero.categoryLinks.length > 0
        ? base.hero.categoryLinks
        : (defaultConfig.hero?.categoryLinks || []),
      bgImage: finalDesktop.length > 0 ? finalDesktop[0] : ''
    };
  }
  return normalizeNavbar(normalizeSections(normalizeColors(base)));
}

export function SiteConfigProvider({ children }) {
  const [config, setConfig] = useState(getInitialConfig);
  const [savedConfig, setSavedConfig] = useState(getInitialConfig);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isLoading, setIsLoading] = useState(() => !getInitialLocalConfig());
  const channelRef = useRef(null);
  const sourceRef = useRef('init');
  const configRef = useRef(config);
  const hasUnsavedChangesRef = useRef(false);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    hasUnsavedChangesRef.current = hasUnsavedChanges;
  }, [hasUnsavedChanges]);

  // IndexedDB Fast Path: Query high-capacity storage on mount (<15ms)
  // Ensures banners and products are immediately visible even if LocalStorage was evicted
  useEffect(() => {
    let isMounted = true;
    async function hydrateFromIndexedDB() {
      try {
        const stored = await getStoredConfig();
        if (!isMounted || !stored) return;

        // If IndexedDB has valid data and we haven't received unsaved edits from user
        if (sourceRef.current === 'init' || sourceRef.current === 'storage') {
          const merged = normalizeNavbar(normalizeSections(normalizeColors(deepMerge(defaultConfig, stored))));
          if (Array.isArray(stored.products) && stored.products.length > 0) {
            merged.products = stored.products;
          }
          if (Array.isArray(stored.categories) && stored.categories.length > 0) {
            merged.categories = stored.categories;
          }
          if (stored.hero && Array.isArray(stored.hero.images)) {
            const cleanImgs = stored.hero.images
              .filter((img) => typeof img === 'string' && !img.includes('photo-1596040033229-a9821ebd058d'))
              .map((img, idx) => {
                if (typeof img === 'string' && img.startsWith('data:image/webp;base64,') && defaultConfig.hero?.images?.[idx]) {
                  return defaultConfig.hero.images[idx];
                }
                return img;
              });
            const cleanMobile = Array.isArray(stored.hero.mobileImages)
              ? stored.hero.mobileImages
                  .filter((img) => typeof img === 'string' && !img.includes('photo-1596040033229-a9821ebd058d'))
                  .map((img, idx) => {
                    if (typeof img === 'string' && img.startsWith('data:image/webp;base64,') && defaultConfig.hero?.mobileImages?.[idx]) {
                      return defaultConfig.hero.mobileImages[idx];
                    }
                    return img;
                  })
              : (defaultConfig.hero?.mobileImages || []);
            if (cleanImgs.length > 0) {
              merged.hero = {
                ...merged.hero,
                ...stored.hero,
                images: cleanImgs,
                mobileImages: cleanMobile,
                bgImage: cleanImgs[0]
              };
            }
          }
          sourceRef.current = 'storage';
          setConfig(merged);
          setSavedConfig(merged);
          setIsLoading(false);
        }
      } catch (err) {
        console.warn('IndexedDB initial hydration warning:', err);
      }
    }
    hydrateFromIndexedDB();
    return () => {
      isMounted = false;
    };
  }, []);

  // Setup BroadcastChannel for cross-context (iframe/tabs) live preview sync
  useEffect(() => {
    channelRef.current = new BroadcastChannel('siteconfig-sync');
    
    channelRef.current.onmessage = (e) => {
      if (e.data && e.data.type === 'SYNC_CONFIG') {
        sourceRef.current = 'sync';
        setConfig(prev => {
          // Prevent infinite loop
          if (JSON.stringify(prev) !== JSON.stringify(e.data.payload)) {
            return e.data.payload;
          }
          return prev;
        });
      } else if (e.data && e.data.type === 'REQUEST_CONFIG') {
        // Broadcast unsaved changes to new tabs that just opened
        if (hasUnsavedChangesRef.current && channelRef.current) {
          channelRef.current.postMessage({ type: 'SYNC_CONFIG', payload: configRef.current });
        }
      }
    };

    // Ask other tabs for their unsaved config
    channelRef.current.postMessage({ type: 'REQUEST_CONFIG' });

    return () => {
      channelRef.current?.close();
    };
  }, []);

  // Broadcast config changes
  useEffect(() => {
    if (!isLoading && channelRef.current && sourceRef.current === 'user') {
      channelRef.current.postMessage({ type: 'SYNC_CONFIG', payload: config });
    }
  }, [config, isLoading]);

  // Load data from API (Stale-While-Revalidate pattern with concurrent product fast-path)
  useEffect(() => {
    let isCancelled = false;

    async function loadData() {
      try {
        // Fast-path: Concurrently fetch /products/ so updated product images show up immediately
        // without waiting for the full monolithic /config/ payload to parse
        const productsPromise = fetch(`${API_BASE_URL}/products/`).then(async (res) => {
          if (!res || !res.ok) return null;
          return res.json().catch(() => null);
        }).catch(() => null);

        productsPromise.then((fastProducts) => {
          if (isCancelled || !Array.isArray(fastProducts) || fastProducts.length === 0) return;
          if (sourceRef.current === 'init' || sourceRef.current === 'storage' || sourceRef.current === 'api') {
            setConfig((prev) => {
              const prevSig = (prev.products || []).map((p) => `${p.id}:${p.image || ''}`).join('|');
              const newSig = fastProducts.map((p) => `${p.id}:${p.image || ''}`).join('|');
              if (prevSig !== newSig) {
                return {
                  ...prev,
                  products: fastProducts
                };
              }
              return prev;
            });
          }
        });

        const configRes = await fetch(`${API_BASE_URL}/config/`).catch(() => null);

        if (isCancelled) return;

        // If backend returned 304 Not Modified, cached client data is already up to date
        if (configRes && configRes.status === 304) {
          setIsLoading(false);
          return;
        }

        const configData = (configRes && configRes.ok) ? await configRes.json().catch(() => null) : null;

        if (!configData) {
          throw new Error('Server returned no configuration');
        }

        // Check if products or categories are missing (e.g. older backend version fallback)
        let productsData = configData.products;
        let categoriesData = configData.categories;
        if (!Array.isArray(productsData) || !Array.isArray(categoriesData)) {
          const [pRes, cRes] = await Promise.all([
            !Array.isArray(productsData) ? fetch(`${API_BASE_URL}/products/`).catch(() => null) : null,
            !Array.isArray(categoriesData) ? fetch(`${API_BASE_URL}/categories/`).catch(() => null) : null
          ]);
          if (pRes && pRes.ok) productsData = await pRes.json().catch(() => null);
          if (cRes && cRes.ok) categoriesData = await cRes.json().catch(() => null);
        }

        const validConfigData = configData || {};
        const mergedConfig = normalizeNavbar(normalizeSections(normalizeColors(deepMerge(defaultConfig, validConfigData))));

        // Ensure backend sections are fully merged, deduplicated and normalized
        if (configData.sections && Array.isArray(configData.sections)) {
          mergedConfig.sections = configData.sections;
          normalizeSections(mergedConfig);
        }


        // Ensure delivery steps have valid image fallback and all default steps are preserved
        if (mergedConfig.delivery && Array.isArray(defaultConfig.delivery?.steps)) {
          const rawSteps = Array.isArray(mergedConfig.delivery.steps) ? mergedConfig.delivery.steps : [];
          mergedConfig.delivery.steps = defaultConfig.delivery.steps.map((defStep, i) => {
            const rawStep = rawSteps[i] || {};
            return {
              ...defStep,
              ...rawStep,
              image: rawStep.image || defStep.image || '',
              label: rawStep.label || defStep.label || '',
            };
          });
          if (rawSteps.length > defaultConfig.delivery.steps.length) {
            mergedConfig.delivery.steps.push(...rawSteps.slice(defaultConfig.delivery.steps.length));
          }
        }

        // Ensure press logos have valid image fallback
        if (mergedConfig.press && Array.isArray(mergedConfig.press.logos) && Array.isArray(defaultConfig.press?.logos)) {
          mergedConfig.press.logos = mergedConfig.press.logos.map((logo, i) => {
            const defLogo = defaultConfig.press.logos[i];
            return {
              ...defLogo,
              ...logo,
              image: logo.image || defLogo?.image || ''
            };
          });
        }

        // Ensure reviewsSection does not retain legacy /images/rating.png or legacy base64, and fall back to defaultConfig.reviewsSection.image
        if (mergedConfig.reviewsSection) {
          if (!mergedConfig.reviewsSection.image || mergedConfig.reviewsSection.image === '/images/rating.png' || (typeof mergedConfig.reviewsSection.image === 'string' && mergedConfig.reviewsSection.image.startsWith('data:image/webp;base64,UklGRsgMAAB'))) {
            mergedConfig.reviewsSection.image = defaultConfig.reviewsSection?.image || '';
          }
        }

        // Ensure ourStory has high clarity image fallback
        if (mergedConfig.ourStory) {
          if (
            mergedConfig.ourStory.image === '/images/our-story.png' ||
            (typeof mergedConfig.ourStory.image === 'string' && mergedConfig.ourStory.image.includes('images.unsplash.com') && mergedConfig.ourStory.image.includes('w=800'))
          ) {
            mergedConfig.ourStory.image = defaultConfig.ourStory?.image || 'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?auto=format&fit=crop&q=95&w=1800';
          }
        }

        // Ensure hero images are valid arrays respecting backend user data without forcing default banners
        if (configData.hero && typeof configData.hero === 'object') {
          const rawHeroImgs = (Array.isArray(configData.hero.images)
            ? configData.hero.images
            : (configData.hero.bgImage ? [configData.hero.bgImage] : [])
          ).filter((img) => typeof img === 'string' && !img.includes('photo-1596040033229-a9821ebd058d'));

          const rawMobileImgs = (Array.isArray(configData.hero.mobileImages)
            ? configData.hero.mobileImages
            : []
          ).filter((img) => typeof img === 'string' && !img.includes('photo-1596040033229-a9821ebd058d'));

          const finalDesktop = rawHeroImgs.length > 0 ? rawHeroImgs : (defaultConfig.hero?.images || []);
          const finalMobile = rawMobileImgs.length > 0 ? rawMobileImgs : (defaultConfig.hero?.mobileImages || []);

          mergedConfig.hero = {
            ...mergedConfig.hero,
            ...configData.hero,
            images: finalDesktop,
            mobileImages: finalMobile,
            productLinks: Array.isArray(configData.hero.productLinks) && configData.hero.productLinks.length > 0
              ? configData.hero.productLinks
              : (defaultConfig.hero?.productLinks || []),
            categoryLinks: Array.isArray(configData.hero.categoryLinks) && configData.hero.categoryLinks.length > 0
              ? configData.hero.categoryLinks
              : (defaultConfig.hero?.categoryLinks || []),
            bgImage: finalDesktop.length > 0 ? finalDesktop[0] : ''
          };
        } else if (!Array.isArray(mergedConfig.hero?.images)) {
          mergedConfig.hero = {
            ...(mergedConfig.hero || {}),
            images: [],
            mobileImages: [],
            productLinks: [],
            categoryLinks: [],
            bgImage: ''
          };
        }

        // Backend products are authoritative. Check both standalone productsData and bundled configData.products
        const rawProducts = (Array.isArray(productsData) && productsData.length > 0)
          ? productsData
          : (Array.isArray(validConfigData.products) && validConfigData.products.length > 0 ? validConfigData.products : null);

        let finalProducts = [];
        if (rawProducts && rawProducts.length > 0) {
          finalProducts = rawProducts.map((p) => {
            const def = defaultConfig.products?.find((dp) => dp.id === p.id);
            // Server data is authoritative: if image is explicitly provided (even empty string ""), respect it!
            const image = (p.image !== undefined && p.image !== null) 
              ? p.image 
              : (def?.image || '');
            const images = Array.isArray(p.images)
              ? p.images
              : (image ? [image] : (Array.isArray(def?.images) ? def.images : []));
            return {
              ...p,
              image: image || (images[0] || ''),
              images: images,
              description: (p.description !== undefined && p.description !== null) 
                ? p.description 
                : (def?.description || ''),
            };
          });
        } else {
          finalProducts = defaultConfig.products || [];
        }

        // Merge backend categories with default categories
        const rawCategories = (Array.isArray(categoriesData) && categoriesData.length > 0)
          ? categoriesData
          : (Array.isArray(validConfigData.categories) && validConfigData.categories.length > 0 ? validConfigData.categories : null);

        let finalCategories = [];
        if (rawCategories && rawCategories.length > 0) {
          finalCategories = rawCategories.map((c) => ({ id: c.category_id || c.id, label: c.label }));
          const existingCatIds = new Set(finalCategories.map((c) => c.id));
          const defaultCats = defaultConfig.categories || [
            { id: 'all', label: 'All' },
            { id: 'spices', label: 'Spices' },
            { id: 'snacks', label: 'Snacks' },
            { id: 'honey', label: 'Honey' },
            { id: 'whole-grains', label: 'Whole Grains' },
          ];
          const missingCats = defaultCats.filter((dc) => !existingCatIds.has(dc.id));
          if (missingCats.length > 0) {
            finalCategories = [...finalCategories, ...missingCats];
          }
        } else {
          finalCategories = defaultConfig.categories || [
            { id: 'all', label: 'All' },
            { id: 'spices', label: 'Spices' },
            { id: 'snacks', label: 'Snacks' },
            { id: 'honey', label: 'Honey' },
            { id: 'whole-grains', label: 'Whole Grains' },
          ];
        }

        const fullConfig = {
          ...mergedConfig,
          products: finalProducts,
          categories: finalCategories
        };

        setSavedConfig(fullConfig);
        saveLocalConfig(fullConfig);
        setStoredConfig(fullConfig);

        // Only set config if we haven't already received unsaved changes from sync
        if (sourceRef.current === 'init' || sourceRef.current === 'storage' || sourceRef.current === 'api') {
          sourceRef.current = 'api';
          if (JSON.stringify(configRef.current) !== JSON.stringify(fullConfig)) {
            setConfig(fullConfig);
          }
        }
      } catch (error) {
        console.error("Failed to load config from API, using cached or default data", error);
        if (sourceRef.current === 'init' || sourceRef.current === 'api') {
          sourceRef.current = 'api';
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }
    loadData();
    return () => {
      isCancelled = true;
    };
  }, []);

  // Track unsaved changes
  useEffect(() => {
    if (isLoading) return;
    const isDifferent = JSON.stringify(config) !== JSON.stringify(savedConfig);
    setHasUnsavedChanges(isDifferent);
  }, [config, savedConfig, isLoading]);

  const updateConfig = useCallback(
    (path, value) => {
      sourceRef.current = 'user';
      setConfig((prev) => {
        const keys = path.split('.');
        const next = JSON.parse(JSON.stringify(prev));
        let obj = next;
        for (let i = 0; i < keys.length - 1; i++) {
          obj = obj[keys[i]];
        }
        obj[keys[keys.length - 1]] = value;
        return next;
      });
    },
    []
  );

  const updateProduct = useCallback(
    (productId, updates) => {
      sourceRef.current = 'user';
      setConfig((prev) => {
        const next = { ...prev, products: prev.products.map((p) => (p.id === productId ? { ...p, ...updates } : p)) };
        return next;
      });
    },
    []
  );

  const addProduct = useCallback(
    (product) => {
      sourceRef.current = 'user';
      setConfig((prev) => {
        const maxId = prev.products.reduce((max, p) => Math.max(max, Number(p.id) || 0), 0);
        const assignedId = product.id || (maxId + 1);
        return { ...prev, products: [...prev.products, { ...product, id: assignedId }] };
      });
    },
    []
  );

  const deleteProduct = useCallback(
    (productId) => {
      sourceRef.current = 'user';
      setConfig((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== productId),
      }));
    },
    []
  );

  const saveConfig = useCallback(async (configOverride) => {
    const rawConfig = configOverride || config;
    // Deep clone and ensure fallback images are preserved so saving never sends empty images
    const configToSave = JSON.parse(JSON.stringify(rawConfig));
    if (configToSave.delivery && Array.isArray(configToSave.delivery.steps) && Array.isArray(defaultConfig.delivery?.steps)) {
      configToSave.delivery.steps = configToSave.delivery.steps.map((step, i) => ({
        ...defaultConfig.delivery.steps[i],
        ...step,
        image: step.image || defaultConfig.delivery.steps[i]?.image || ''
      }));
    }
    if (configToSave.press && Array.isArray(configToSave.press.logos) && Array.isArray(defaultConfig.press?.logos)) {
      configToSave.press.logos = configToSave.press.logos.map((logo, i) => ({
        ...defaultConfig.press.logos[i],
        ...logo,
        image: logo.image || defaultConfig.press.logos[i]?.image || ''
      }));
    }
    if (configToSave.reviewsSection && !configToSave.reviewsSection.image && defaultConfig.reviewsSection?.image) {
      configToSave.reviewsSection.image = defaultConfig.reviewsSection.image;
    }
    if (configToSave.hero && Array.isArray(configToSave.hero.images)) {
      if (configToSave.hero.images.length === 0) {
        configToSave.hero.bgImage = '';
        configToSave.hero.mobileImages = [];
        configToSave.hero.productLinks = [];
        configToSave.hero.categoryLinks = [];
      } else {
        configToSave.hero.bgImage = configToSave.hero.images[0];
      }
    }
    if (configToSave.products && Array.isArray(configToSave.products)) {
      configToSave.products = configToSave.products.map((p) => {
        const images = Array.isArray(p.images) ? p.images.filter(Boolean) : [];
        const primaryImage = images.length > 0 ? images[0] : '';
        return {
          ...p,
          images,
          image: primaryImage,
        };
      });
    }

    try {
      let response = await fetch(`${API_BASE_URL}/config/`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(configToSave)
      });
      
      // If direct request failed with network error or 404/405, try relative /api/config/ fallback
      if (!response.ok && API_BASE_URL !== '/api' && typeof window !== 'undefined' && window.location.hostname !== 'localhost') {
        try {
          const fallbackRes = await fetch('/api/config/', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(configToSave)
          });
          if (fallbackRes.ok) {
            response = fallbackRes;
          }
        } catch {
          // ignore fallback error and handle original response
        }
      }
      
      if (!response.ok) {
        let errMsg = `Server returned status ${response.status}`;
        try {
          const errData = await response.json();
          if (errData?.message || errData?.detail || errData?.error) {
            errMsg = errData.message || errData.detail || errData.error;
          }
        } catch {
          // Response wasn't JSON
        }
        throw new Error(errMsg);
      }
      
      const result = await response.json();
      const backendData = result?.config_data || {};
      const updatedConfig = {
        ...config,
        ...configToSave,
        ...backendData,
        products: configToSave.products !== undefined ? configToSave.products : config.products,
        categories: configToSave.categories !== undefined ? configToSave.categories : config.categories
      };

      setConfig(updatedConfig);
      setSavedConfig(updatedConfig);
      saveLocalConfig(updatedConfig);
      setStoredConfig(updatedConfig);

      // Broadcast immediately across open tabs and preview iframe
      if (channelRef.current) {
        channelRef.current.postMessage({ type: 'SYNC_CONFIG', payload: updatedConfig });
      }

      return { success: true };
    } catch (error) {
      console.error("Error saving config:", error);
      alert(`Failed to save configuration to the server: ${error.message || 'Network or Server Error'}`);
      return { success: false, error };
    }
  }, [config]);

  const resetConfig = useCallback(() => {
    sourceRef.current = 'user';
    setConfig(savedConfig);
  }, [savedConfig]);

  const resetToDefaults = useCallback(() => {
    sourceRef.current = 'user';
    setConfig(defaultConfig);
    setSavedConfig(defaultConfig);
    try {
      saveLocalConfig(defaultConfig);
      setStoredConfig(defaultConfig);
    } catch {}
  }, []);

  const value = useMemo(
    () => ({
      config,
      setConfig,
      updateConfig,
      updateProduct,
      addProduct,
      deleteProduct,
      saveConfig,
      resetConfig,
      resetToDefaults,
      hasUnsavedChanges,
      isLoading
    }),
    [config, updateConfig, updateProduct, addProduct, deleteProduct, saveConfig, resetConfig, resetToDefaults, hasUnsavedChanges, isLoading]
  );

  return <SiteConfigContext.Provider value={value}>{children}</SiteConfigContext.Provider>;
}

export function useSiteConfig() {
  const context = useContext(SiteConfigContext);
  if (!context) {
    throw new Error('useSiteConfig must be used within a SiteConfigProvider');
  }
  return context;
}
