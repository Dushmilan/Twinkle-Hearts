import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import {
  Heart,
  Gift,
  Handshake,
  Star,
  Sparkle,
  ShoppingCart,
  ArrowRight,
} from 'lucide-react';
import ProductCard from '../../components/UI/ProductCard';
import Reveal from '../../components/UI/Reveal';
import { api } from '../../api';
import { getImageSrc } from '../../utils/images';
import { buildWhatsAppLink } from '../../utils/whatsapp';
import type { ProductListItem } from '@twinkle-hearts/shared';

function WhatsappLogo({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
    </svg>
  );
}

const CATEGORIES = [
  { key: 'birthday', label: 'Birthday', icon: Gift },
  { key: 'love', label: 'Love', icon: Heart },
  { key: 'anniversary', label: 'Anniversary', icon: Heart },
  { key: 'friendship', label: 'Friendship', icon: Handshake },
  { key: 'festival', label: 'Festival', icon: Star },
  { key: 'rangoli', label: 'Rangoli', icon: Sparkle },
  { key: 'sympathy', label: 'Sympathy', icon: Sparkle },
] as const;

const TESTIMONIALS = [
  {
    id: '1',
    name: 'Nipun S.',
    role: 'Sent to Mom',
    quote: 'I sent this to my mom on her 60th birthday and she cried happy tears.',
  },
  {
    id: '2',
    name: 'Amara K.',
    role: 'Sent to best friend',
    quote: 'Such a meaningful way to say I miss you. My friend in Jaffna loved it.',
  },
  {
    id: '3',
    name: 'David L.',
    role: 'Anniversary surprise',
    quote: 'Ordered three cards for my wife. Each one more beautiful than the last.',
  },
];

export default function HomePage() {
  const [featuredProducts, setFeaturedProducts] = useState<ProductListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const heroRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchFeaturedProducts();
  }, []);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!heroRef.current) return;
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
    tl.fromTo('.hero-eyebrow', { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.5 })
      .fromTo('.hero-headline', { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.5 }, '-=0.3')
      .fromTo('.hero-subtext', { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.5 }, '-=0.3')
      .fromTo('.hero-buttons', { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.5 }, '-=0.2')
      .fromTo('.hero-image', { opacity: 0, scale: 0.97 }, { opacity: 1, scale: 1, duration: 0.6 }, '-=0.3');
    return () => { tl.kill(); };
  }, []);

  async function fetchFeaturedProducts() {
    setLoading(true);
    try {
      const data = await api.products.list({ limit: 8 });
      setFeaturedProducts(data.products || []);
    } catch (err) {
      console.error('Error fetching featured products:', err);
    } finally {
      setLoading(false);
    }
  }

  // TODO: replace with real card photography (hero shot, portrait orientation).
  const heroImage = featuredProducts[0]?.images[0]
    ? getImageSrc(featuredProducts[0].images[0])
    : 'https://picsum.photos/seed/twinkle-hero-card/600/800';
  const heroImageAlt = featuredProducts[0]?.name ?? 'Handcrafted greeting card';

  return (
    <div className="relative">
      <section ref={heroRef} className="relative overflow-hidden bg-twinkle-canvas">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center min-h-[70dvh]">
            <div className="lg:col-span-7 relative z-10">
              <div className="hero-eyebrow">
                <span className="section-eyebrow mb-8 inline-flex">
                  <Sparkle size={12} aria-hidden="true" />
                  Handcrafted greeting cards
                </span>
              </div>

              <h1 className="hero-headline text-4xl sm:text-5xl lg:text-6xl font-display font-semibold tracking-tight-display leading-[1.05]">
                Say it with a <span className="text-twinkle-rose">beautiful card</span>
              </h1>

              <p lang="ta" className="mt-4 text-xl sm:text-2xl leading-snug text-twinkle-ink/80">
                <span className="text-twinkle-rose">ஒரு அழகான</span> அட்டையுடன்
              </p>

              <p lang="si" className="mt-1 text-xl sm:text-2xl leading-snug text-twinkle-ink/80">
                <span className="text-twinkle-rose">ලස්සන කාඩ්</span> එකකින් කියන්න
              </p>

              <p className="hero-subtext mt-6 font-body text-base text-twinkle-ink/60 leading-relaxed max-w-[52ch]">
                Greeting cards that speak from the heart.
              </p>

              <div className="hero-buttons mt-8 flex flex-col sm:flex-row items-start gap-3">
                <Link
                  to="/shop"
                  className="inline-flex items-center justify-center gap-2.5 px-8 py-3 rounded-full bg-twinkle-ink hover:bg-twinkle-ink/90 text-white font-semibold text-sm transition-all active:scale-[0.98] shadow-lg shadow-twinkle-ink/10 min-h-[44px]"
                >
                  Find Your Card
                </Link>
                <a
                  href={buildWhatsAppLink()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2.5 px-8 py-3 rounded-full border border-twinkle-mist bg-transparent hover:bg-twinkle-mist/20 text-twinkle-ink/70 font-semibold text-sm transition-all active:scale-[0.98] min-h-[44px]"
                >
                  <WhatsappLogo size={18} />
                  WhatsApp us
                </a>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="hero-image relative mx-auto w-full max-w-[420px]">
                <div className="overflow-hidden rounded-container shadow-paper-lg border border-twinkle-mist">
                  <img
                    src={heroImage}
                    alt={heroImageAlt}
                    className="w-full aspect-[3/4] object-cover"
                    loading="eager"
                  />
                </div>
                <div className="absolute -bottom-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white border border-twinkle-mist shadow-paper px-5 py-2.5 text-sm font-body font-medium text-twinkle-ink/70">
                  Made in Colombo, Sri Lanka
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-twinkle-canvas">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
          <Reveal>
            <div className="flex items-end justify-between mb-10">
              <h2 className="section-heading">Shop by occasion</h2>
              <Link
                to="/shop"
                className="hidden sm:flex items-center gap-1 text-sm font-semibold text-twinkle-ink hover:text-twinkle-rose transition-colors font-body min-h-[44px]"
              >
                View all <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </Reveal>

          <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-4 snap-x snap-mandatory scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-4 lg:grid-cols-7 sm:overflow-visible">
            {CATEGORIES.map((cat) => (
              <Link
                key={cat.key}
                to={`/shop?category=${cat.key}`}
                className="snap-start shrink-0 w-36 sm:w-auto flex flex-col items-start gap-4 p-5 rounded-2xl bg-white border border-twinkle-mist hover:border-twinkle-rose/40 hover:shadow-paper-md transition-all duration-200 active:scale-[0.97] min-h-[44px]"
              >
                <div className="w-11 h-11 rounded-xl flex items-center justify-center bg-twinkle-sage/15">
                  <cat.icon size={22} className="text-twinkle-sage" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-semibold text-sm text-twinkle-ink/70">
                    {cat.label}
                  </h3>
                  <p className="text-xs text-twinkle-ink/40 mt-0.5">Browse cards</p>
                </div>
              </Link>
            ))}
          </div>

          <div className="mt-6 sm:hidden text-center">
            <Link to="/shop" className="text-sm font-semibold text-twinkle-ink hover:text-twinkle-rose transition-colors inline-flex items-center gap-1 font-body min-h-[44px]">
              View all categories <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <section className="bg-twinkle-canvas">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
          <Reveal>
            <div className="flex items-end justify-between mb-10">
              <div>
                <h2 className="section-heading">Popular cards</h2>
                <p className="section-subheading mt-1">
                  Our most-loved greeting cards, handpicked for every occasion
                </p>
              </div>
              <Link
                to="/shop"
                className="hidden sm:flex items-center gap-1 text-sm font-semibold text-twinkle-ink hover:text-twinkle-rose transition-colors font-body min-h-[44px]"
              >
                View all <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </Reveal>

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
              {[...Array(4)].map((_, i) => (
                <div key={i} className="card overflow-hidden">
                  <div className="skeleton-card-image" />
                  <div className="p-4 space-y-3">
                    <div className="h-3 skeleton-shimmer w-16" />
                    <div className="h-4 skeleton-shimmer" />
                    <div className="flex justify-between items-center pt-1">
                      <div className="h-5 skeleton-shimmer w-20" />
                      <div className="h-8 skeleton-shimmer w-8 rounded-xl" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : featuredProducts.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon">
                <Heart size={24} aria-hidden="true" />
              </div>
              <p className="empty-state-title">No cards yet</p>
              <p className="empty-state-text">
                We are adding new designs. Check back soon or browse our collection.
              </p>
              <Link to="/shop" className="btn-primary text-sm mt-6">
                Browse All Cards
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
              {featuredProducts.slice(0, 4).map((product, i) => (
                <Reveal key={product.id} delay={i * 60} className={i === 0 ? 'col-span-2' : ''}>
                  <ProductCard product={product} />
                </Reveal>
              ))}
            </div>
          )}

          <div className="mt-8 sm:hidden text-center">
            <Link to="/shop" className="btn-ghost text-sm min-h-[44px]">
              View All Cards
            </Link>
          </div>
        </div>
      </section>

      <section className="bg-white border-y border-twinkle-mist/60">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
          <Reveal>
            <h2 className="section-heading text-center">Loved across the island</h2>
          </Reveal>

          <figure className="mt-12 text-center">
            <blockquote className="font-display text-2xl sm:text-3xl leading-snug text-twinkle-ink">
              “{TESTIMONIALS[0].quote}”
            </blockquote>
            <figcaption className="mt-4 text-sm font-body text-twinkle-ink/60">
              {TESTIMONIALS[0].name} <span aria-hidden="true">·</span> {TESTIMONIALS[0].role}
            </figcaption>
          </figure>

          <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 gap-8">
            {TESTIMONIALS.slice(1).map((testimonial) => (
              <Reveal key={testimonial.id}>
                <figure className="border-t border-twinkle-mist pt-6">
                  <blockquote className="font-display text-lg leading-snug text-twinkle-ink">
                    “{testimonial.quote}”
                  </blockquote>
                  <figcaption className="mt-3 text-sm font-body text-twinkle-ink/60">
                    {testimonial.name} <span aria-hidden="true">·</span> {testimonial.role}
                  </figcaption>
                </figure>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-twinkle-sage text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16">
            <Reveal>
              <div>
                <h2 className="text-3xl sm:text-4xl font-display font-semibold tracking-tight text-white">
                  Bringing joy, one card at a time
                </h2>
                <p className="mt-5 text-base text-white/80 leading-relaxed font-body max-w-[52ch]">
                  At TwinkleHearts, every occasion deserves something special. Our cards are
                  designed in Colombo and made to make your loved ones smile.
                </p>
              </div>
            </Reveal>
            <div>
              <ul className="divide-y divide-white/15">
                <Reveal>
                  <li className="flex items-start gap-4 py-5">
                    <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center flex-shrink-0">
                      <Sparkle size={18} className="text-white" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm text-white">Original designs</h3>
                      <p className="text-sm text-white/70">Handcrafted artwork for every occasion</p>
                    </div>
                  </li>
                </Reveal>
                <Reveal delay={60}>
                  <li className="flex items-start gap-4 py-5">
                    <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center flex-shrink-0">
                      <WhatsappLogo size={18} className="text-white" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm text-white">Order on WhatsApp</h3>
                      <p className="text-sm text-white/70">Personal, direct, and human</p>
                    </div>
                  </li>
                </Reveal>
                <Reveal delay={120}>
                  <li className="flex items-start gap-4 py-5">
                    <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center flex-shrink-0">
                      <ShoppingCart size={18} className="text-white" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm text-white">Delivered with care</h3>
                      <p className="text-sm text-white/70">Fast and reliable delivery across Sri Lanka</p>
                    </div>
                  </li>
                </Reveal>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-twinkle-canvas">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
          <Reveal>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
              <div>
                <h2 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-twinkle-ink">
                  Ready to make someone smile?
                </h2>
                <p className="mt-2 text-base text-twinkle-ink/60 font-body">
                  Message us and we will help you pick the perfect card.
                </p>
              </div>
              <a
                href={buildWhatsAppLink('Hi! I am looking for a greeting card.')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-full bg-twinkle-rose hover:bg-twinkle-rose/90 text-white font-semibold text-sm transition-all active:scale-[0.98] shadow-rose min-h-[44px] shrink-0"
              >
                <WhatsappLogo size={18} />
                WhatsApp us
              </a>
            </div>
          </Reveal>
        </div>
      </section>
    </div>
  );
}
