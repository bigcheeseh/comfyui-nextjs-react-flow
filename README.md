# GenAI Studio

GenAI Studio is a web-based platform for generating and managing AI-powered visual assets. It allows users to turn text prompts into stunning images and videos using advanced AI models.

## 🚀 Features

- **AI Image Generation:** Convert text descriptions into high-quality images.
- **Progress Tracking:** Real-time polling and progress updates during the generation process.
- **Asset Management:** A dedicated dashboard for users to view, manage, and delete their generated assets.
- **Public Gallery:** Toggle asset visibility to share creations with the community.
- **Secure Storage:** All assets are stored securely in AWS S3 with user-specific private access.
- **Multi-tenant Architecture:** Row-level security (RLS) ensures users can only access their own data.

## 🛠️ Tech Stack

- **Frontend:** [Next.js 15+](https://nextjs.org/) (App Router), [React 19](https://react.dev/), [TanStack Query](https://tanstack.com/query/latest), [Tailwind CSS 4](https://tailwindcss.com/), [Lucide React](https://lucide.dev/).
- **Backend:** Next.js API Routes, [Supabase](https://supabase.com/) (Authentication, PostgreSQL, RLS).
- **Storage:** [AWS S3](https://aws.amazon.com/s3/).
- **Validation:** [Zod](https://zod.dev/).

## 🚦 Getting Started

### Prerequisites

- Node.js (v20+)
- pnpm
- Supabase CLI (optional but recommended)
- AWS Account (for S3 storage)

### Installation

1. **Clone the repository:**
   ```bash
   git clone <repository-url>
   cd image-video-generation
   ```

2. **Install dependencies:**
   ```bash
   pnpm install
   ```

3. **Environment Variables:**
   Create a `.env.local` file in the root directory and add the following:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=your-supabase-url
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
   SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key

   AWS_REGION=your-aws-region
   AWS_ACCESS_KEY_ID=your-aws-access-key-id
   AWS_SECRET_ACCESS_KEY=your-aws-secret-access-key
   AWS_S3_BUCKET=your-s3-bucket-name
   ```

4. **Database Setup:**
   Apply the migrations to your Supabase project:
   ```bash
   supabase migration up
   ```

5. **Run the development server:**
   ```bash
   pnpm dev
   ```

## 📂 Project Structure

- `src/app`: Next.js App Router pages and API routes.
- `src/components`: Reusable UI components.
- `src/lib`: Shared utilities, Supabase clients, and TypeScript types.
- `src/services`: Core logic for ComfyUI integration, S3 storage, and database initialization.
- `supabase/migrations`: SQL migration files for database schema.

## 📝 TODO

- [ ] **ComfyUI Integration:** Replace the current mock service with actual ComfyUI API integration.
- [ ] **Video Generation:** Implement the frontend and backend flow for video generation.
- [ ] **Media Preview:** Display the actual generated images/videos in the dashboard and gallery using S3 pre-signed URLs.
- [ ] **Asset Deletion:** Allow users to permanently delete their assets from both the database and S3.
- [ ] **Search & Filtering:** Add capabilities to search and filter assets in the dashboard and public gallery.
- [ ] **User Profiles:** Create a user settings page for profile management.
- [ ] **Enhanced Error Handling:** Improve retry logic and error reporting for the generation pipeline.
- [ ] **Download Feature:** Allow users to download their generated assets directly.

## 📄 License

This project is licensed under the MIT License.
