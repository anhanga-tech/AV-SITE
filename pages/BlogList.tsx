import React, { useState, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { getAllPosts } from '../lib/mdx';
import { AUTHORS } from '../data/blogData';
import { User, ArrowRight, Search, BookOpen } from 'lucide-react';
import { SocialShare } from '../components/SocialShare';
import { getBlogPostUrl, getBlogHomeUrl, formatDate, buildBlogSearchIndex, filterBlogSearchIndex } from '../utils/blog';
import { optimizeRemoteImageUrl } from '../data/mediaConfig';
import { getCategoryColor } from '../utils/categoryColors';
import { Seo } from '../components/Seo';
import { BreadcrumbSchema } from '../components/schemas/BreadcrumbSchema';
import { BlogCollectionSchema } from '../components/schemas/BlogCollectionSchema';
import { openContactModal } from '../utils/contactForm';
import { BlogImageCredit } from '../components/blog/BlogImageCredit';

/**
 * BlogList Page - Optimized with CSS hover
 *
 * PERFORMANCE WIN:
 * 1. Removed 'hoveredId' state which caused page re-renders on mouse over.
 * 2. Replaced with Tailwind 'group-hover' for CSS-native reactive styling.
 */

const allPosts = getAllPosts();

// PERFORMANCE: every card value that depends only on the (immutable) manifest
// entry is derived once at module load instead of inside the render `.map()`.
// Typing in the search box changes `searchTerm`, which re-renders the grid and
// previously re-ran, per visible post: `optimizeRemoteImageUrl` (which with
// VITE_MEDIA_ENABLE_TRANSFORMS=true — the production setting in wrangler.toml —
// parses two `new URL()`s and rebuilds the /cdn-cgi/image path), `formatDate`'s
// regex, `getBlogPostUrl`, `getCategoryColor` and the AUTHORS lookup. With 34
// posts that was ~170 recomputations (68 of them URL parses) per keystroke, all
// producing byte-identical strings every time.
const blogCards = allPosts.map((post) => ({
    ...post,
    href: `/blog/${post.slug}/`,
    shareUrl: getBlogPostUrl(post.slug),
    imageUrl: optimizeRemoteImageUrl(post.image, 640, 400),
    formattedDate: formatDate(post.date),
    categoryClass: getCategoryColor(post.category),
    authorName: AUTHORS[post.author]?.name ?? post.author,
}));

// JSON-LD da listagem: sempre o acervo completo (não depende do filtro de busca, que é
// estado de cliente e não existe no prerender). Não há paginação em /blog/.
const collectionItems = blogCards.map((post) => ({ name: post.title, url: post.shareUrl }));

// Normalized search haystacks are built once at module load, not per keystroke.
const searchIndex = buildBlogSearchIndex(blogCards);

const BlogList: React.FC = () => {
    const [searchTerm, setSearchTerm] = useState('');
    const searchInputRef = useRef<HTMLInputElement>(null);

    // Memoize the filtered list so it only recomputes when the term changes,
    // and so each keystroke scans precomputed strings instead of re-normalizing
    // every post's title/category/tags.
    const filteredPosts = useMemo(
        () => filterBlogSearchIndex(searchIndex, searchTerm),
        [searchTerm],
    );

    return (
        <>
            <Seo
                title="Blog de Viagens e Dicas Práticas"
                description="Roteiros práticos, dicas de insider e destinos que valem cada centavo. Planejamento de viagem do jeito que deveria ser. Leia no blog da Anhangá!"
                canonical={getBlogHomeUrl()}
            />
            <BreadcrumbSchema items={[
                { name: 'Home', item: 'https://www.anhanga.tur.br/' },
                { name: 'Blog', item: getBlogHomeUrl() }
            ]} />
            <BlogCollectionSchema
                name="Blog de Viagens e Dicas Práticas"
                url={getBlogHomeUrl()}
                description="Roteiros práticos, dicas de insider e destinos que valem cada centavo. Planejamento de viagem do jeito que deveria ser."
                items={collectionItems}
            />
            <div className="min-h-screen bg-brand-surface pt-32 md:pt-36 lg:pt-40 pb-24">
                <div className="container mx-auto px-6">

                {/* Header */}
                <div className="text-center mb-16 max-w-3xl mx-auto">
                    <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full border-2 border-brand-dark bg-brand-yellow text-brand-dark font-black text-xs uppercase tracking-widest shadow-[4px_4px_0px_#0f172a] transform -rotate-1 mb-4">
                        <BookOpen className="size-4" /> Todos os Artigos
                    </div>
                    <h1 className="text-3xl md:text-5xl lg:text-6xl font-black text-brand-dark mb-6">
                        Diário de <span className="text-brand-cyan">Bordo</span>
                    </h1>
                    <p className="text-lg md:text-xl text-zinc-500 font-medium mb-6">
                        Explore nosso acervo completo de dicas, roteiros e segredos de viagem.
                    </p>

                    {/* Search Bar */}
                    <div className="relative max-w-lg mx-auto">
                        <label htmlFor="blog-search-input" className="sr-only">Buscar artigos</label>
                        <input
                            ref={searchInputRef}
                            id="blog-search-input"
                            type="text"
                            placeholder="Buscar por título ou categoria..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full px-6 py-4 rounded-full border-2 border-zinc-200 focus:border-brand-cyan focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-cyan/30 shadow-sm pl-12 text-zinc-700 font-medium transition"
                        />
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400 size-5" />
                    </div>

                    {/* Live result count — announced to screen readers as the filter updates */}
                    <p
                        role="status"
                        aria-live="polite"
                        className="mt-3 min-h-[1.25rem] text-sm font-semibold text-zinc-400"
                        data-testid="blog-search-results-count"
                    >
                        {searchTerm.trim()
                            ? `${filteredPosts.length} ${filteredPosts.length === 1 ? 'artigo encontrado' : 'artigos encontrados'}`
                            : ''}
                    </p>
                </div>

                {/* Grid */}
                {filteredPosts.length > 0 ? (
                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
                        {filteredPosts.map((post, index) => (
                            <Link
                                to={post.href}
                                key={post.slug}
                                className={`
                                group bg-white rounded-3xl p-5 shadow-[0_10px_20px_-5px_rgba(0,0,0,0.05)] border border-zinc-100
                                transform transition duration-300 hover:-translate-y-2 hover:shadow-xl
                                flex flex-col h-full relative z-10
                            `}
                            >
                                {/* Image Area — aspect ratio alternado para ritmo visual */}
                                <div className={`relative ${index % 3 === 1 ? 'aspect-[4/3]' : index % 3 === 2 ? 'aspect-video' : 'aspect-[16/10]'} rounded-2xl overflow-hidden mb-5 bg-zinc-100`}>
                                    <img
                                        src={post.imageUrl}
                                        alt={post.title}
                                        width="640"
                                        height="400"
                                        loading="lazy"
                                        decoding="async"
                                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                                    />
                                    <div className="absolute top-3 right-3 bg-white/90 backdrop-blur rounded-lg px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-800 shadow-sm">
                                        {post.formattedDate}
                                    </div>
                                    <div className="absolute bottom-3 right-3 z-30">
                                        <SocialShare
                                            minimal
                                            url={post.shareUrl}
                                            title={post.title}
                                            excerpt={post.excerpt}
                                        />
                                    </div>
                                </div>
                                <BlogImageCredit post={post} compact />

                                {/* Content */}
                                <div className="flex-1 flex flex-col">
                                    <div className="mb-3">
                                        <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-md border ${post.categoryClass}`}>
                                            {post.category}
                                        </span>
                                    </div>
                                    <h2 className="text-2xl font-extrabold text-zinc-800 mb-3 leading-tight group-hover:text-brand-cyan transition-colors">
                                        {post.title}
                                    </h2>
                                    <p className="text-zinc-500 font-medium leading-relaxed mb-6 flex-1 line-clamp-3">
                                        {post.excerpt}
                                    </p>

                                    <div className="pt-4 border-t border-dashed border-zinc-100 flex items-center justify-between">
                                        <span className="text-xs font-bold text-zinc-400 flex items-center gap-1">
                                            <User className="size-3" /> {post.authorName}
                                        </span>
                                        <span className="size-10 rounded-full flex items-center justify-center transition-colors bg-zinc-100 text-zinc-400 group-hover:bg-brand-cyan group-hover:text-white">
                                            <ArrowRight className="size-5" />
                                        </span>
                                    </div>
                                </div>
                            </Link>
                        ))}
                    </div>
                ) : (
                    <div className="text-center py-20">
                        <p className="text-zinc-400 text-lg font-medium mb-4">Nenhum artigo encontrado com esse termo. 🕵️‍♂️</p>
                        <button
                            type="button"
                            // Prevent the input from blurring on press so the mobile keyboard
                            // stays open when clearing the search.
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                                setSearchTerm('');
                                searchInputRef.current?.focus();
                            }}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border-2 border-brand-cyan text-brand-cyan font-bold text-sm hover:bg-brand-cyan hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan"
                        >
                            Limpar busca
                        </button>
                    </div>
                )}

                {/* Final CTA Section */}
                <div className="mt-24 bg-brand-cyan/10 rounded-[3rem] p-10 md:p-16 text-center border-2 border-brand-cyan/20">
                    <h2 className="text-3xl md:text-5xl font-black text-brand-dark mb-6">
                        Pronto para transformar essas dicas em <span className="text-brand-cyan">Realidade?</span>
                    </h2>
                    <p className="text-xl text-zinc-600 mb-10 max-w-2xl mx-auto">
                        Fale com nossos especialistas e comece a planejar sua viagem personalizada hoje mesmo.
                    </p>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.preventDefault();
                            openContactModal({ source: 'blog-list' });
                        }}
                        className="btn-whatsapp btn-specialist inline-flex items-center gap-3 bg-brand-dark text-white text-lg font-bold px-10 py-5 rounded-2xl shadow-hard-yellow hover:shadow-[2px_2px_0px_theme(colors.brand.yellow)] hover:translate-x-[2px] hover:translate-y-[2px] active:translate-x-[4px] active:translate-y-[4px] active:shadow-none transition"
                        data-tracking="footer-blog-list"
                    >
                        Solicitar Orçamento
                    </button>
                </div>
                </div>
            </div>
        </>
    );
};

export default BlogList;
