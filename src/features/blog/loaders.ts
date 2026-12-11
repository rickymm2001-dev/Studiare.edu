// Cargadores por omisión del blog. Cada pantalla los recibe por props para probarse sin red. Un fallo es un valor, nunca
// una excepción
import {
  listAdminBlogPosts,
  loadBlogPost,
  loadBlogPosts,
  saveBlogPost,
  setBlogPostStatus,
  type AdminBlogPost,
  type BlogAdminResult,
  type BlogPostInput,
  type BlogPostResult,
  type BlogPostsResult,
} from '@/data/blog/blogApi';
import { cloudOrLoad } from '@/features/store/loaders';

export type LoadBlogPosts = (before: string | null) => Promise<BlogPostsResult>;
export type LoadBlogPost = (slug: string) => Promise<BlogPostResult>;

export const defaultLoadBlogPosts: LoadBlogPosts = async (before) => {
  const cloud = await cloudOrLoad();
  return cloud ? loadBlogPosts(cloud, { before }) : { ok: false, reason: 'failed' };
};

export const defaultLoadBlogPost: LoadBlogPost = async (slug) => {
  const cloud = await cloudOrLoad();
  return cloud ? loadBlogPost(cloud, slug) : { ok: false, reason: 'failed' };
};

export interface BlogAdminApi {
  list: () => Promise<BlogAdminResult<AdminBlogPost[]>>;
  save: (id: string | null, input: BlogPostInput) => Promise<BlogAdminResult<string>>;
  setStatus: (id: string, status: 'draft' | 'published') => Promise<BlogAdminResult<boolean>>;
}

const offline = { ok: false, reason: 'network' } as const;

export const defaultBlogAdminApi: BlogAdminApi = {
  list: async () => {
    const cloud = await cloudOrLoad();
    return cloud ? listAdminBlogPosts(cloud) : offline;
  },
  save: async (id, input) => {
    const cloud = await cloudOrLoad();
    return cloud ? saveBlogPost(cloud, id, input) : offline;
  },
  setStatus: async (id, status) => {
    const cloud = await cloudOrLoad();
    return cloud ? setBlogPostStatus(cloud, id, status) : offline;
  },
};
