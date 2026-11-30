/**
 * 社区页面 - 发现校园精彩生活！🌐
 * @author BaSui 😎
 * @description 社区动态、帖子发布、点赞评论、标签筛选
 * @updated 2025-11-08 - 集成标签功能、美化UI
 */

import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Empty, Skeleton, Space, Tag as AntTag, Tabs, Typography } from 'antd';
import { Modal, Input } from '@campus/shared/components';
import { postService, tagService, topicService, communityService } from '@campus/shared/services';
import type { Tag } from '@campus/shared/services/tag';
import type { Topic } from '@campus/shared/services/topic';
import { useAuthStore, useNotificationStore } from '../../store';
import LeftSidebar from './components/LeftSidebar';
import PostCard from './components/PostCard';
import type { Post } from './components/PostCard';
import RightSidebar from './components/RightSidebar';
import MarkdownEditor from '../../components/MarkdownEditor';
import './Community.css';

// ==================== 类型定义 ====================

interface Comment {
  commentId: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  content: string;
  createdAt: string;
}

/**
 * 社区页面组件
 */
const Community: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useNotificationStore();
  const currentUser = useAuthStore((state) => state.user);

  // ==================== 状态管理 ====================

  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [page, setPage] = useState(1);

  // 发布动态弹窗
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [publishContent, setPublishContent] = useState('');
  const [publishImages, setPublishImages] = useState<string[]>([]);
  const [publishTagIds, setPublishTagIds] = useState<number[]>([]);
  const [publishTopicIds, setPublishTopicIds] = useState<number[]>([]); // 新增：话题ID列表
  const [publishing, setPublishing] = useState(false);

  // 草稿保存
  const DRAFT_KEY = 'community_post_draft';

  /**
   * 从 localStorage 加载草稿
   */
  useEffect(() => {
    try {
      const savedDraft = localStorage.getItem(DRAFT_KEY);
      if (savedDraft) {
        const draft = JSON.parse(savedDraft);
        // 仅在内容不为空时提示
        if (draft.content && !publishContent) {
          const shouldRestore = window.confirm('检测到未发布的草稿，是否恢复？');
          if (shouldRestore) {
            setPublishContent(draft.content);
            setPublishTagIds(draft.tagIds || []);
          } else {
            localStorage.removeItem(DRAFT_KEY);
          }
        }
      }
    } catch (error) {
      console.error('加载草稿失败：', error);
    }
  }, []);

  /**
   * 自动保存草稿（每 5 秒）
   */
  useEffect(() => {
    if (!publishContent) return;

    const timer = setTimeout(() => {
      try {
        const draft = {
          content: publishContent,
          tagIds: publishTagIds,
          timestamp: Date.now(),
        };
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      } catch (error) {
        console.error('保存草稿失败：', error);
      }
    }, 5000); // 5秒后保存

    return () => clearTimeout(timer);
  }, [publishContent, publishTagIds]);

  // 评论弹窗
  const [showCommentModal, setShowCommentModal] = useState(false);
  const [currentPost, setCurrentPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentContent, setCommentContent] = useState('');
  const [commenting, setCommenting] = useState(false);

  // 标签筛选
  const [activeTab, setActiveTab] = useState('all');
  const [tags, setTags] = useState<Tag[]>([]);
  const [loadingTags, setLoadingTags] = useState(false);
  const [selectedTagId, setSelectedTagId] = useState<number | null>(null);

  // 话题列表
  const [topics, setTopics] = useState<Topic[]>([]);
  const [hotTags, setHotTags] = useState<Array<{ id: number; name: string; usageCount?: number }>>([]);
  const [hotTopics, setHotTopics] = useState<Array<{ id: number; name: string; description?: string; postCount?: number; followerCount?: number }>>([]);
  // 关注流缓存与游标
  const [followedPostIds, setFollowedPostIds] = useState<number[]>([]);
  const [followedCursor, setFollowedCursor] = useState(0);

  // ==================== 数据加载 ====================

  /**
   * 加载标签列表
   */
  const loadTags = async () => {
    try {
      setLoadingTags(true);
      // 🚀 调用真实后端 API 获取标签列表
      const response = await tagService.list({
        status: 'ENABLED' as any,
        size: 50,
      });

      if (Array.isArray(response)) {
        setTags(response);
      }
    } catch (err: any) {
      console.error('加载标签失败：', err);
      // 静默失败，不影响主要功能
    } finally {
      setLoadingTags(false);
    }
  };

  /**
   * 加载热门标签
   */
  const loadHotTags = async () => {
    try {
      const hotTagsData = await tagService.getHotTags(10);
      setHotTags(hotTagsData.map(tag => ({
        id: tag.id,
        name: tag.name,
        usageCount: tag.usageCount,
      })));
    } catch (err: any) {
      console.error('加载热门标签失败：', err);
    }
  };

  /**
   * 加载话题列表
   */
  const loadTopics = async () => {
    try {
      const allTopics = await topicService.getAll();
      setTopics(allTopics);
    } catch (err: any) {
      console.error('加载话题失败：', err);
    }
  };

  /**
   * 加载热门话题
   */
  const loadHotTopics = async () => {
    try {
      const hotTopicsData = await topicService.getHotTopics();
      setHotTopics(hotTopicsData.map(topic => ({
        id: topic.id,
        name: topic.name,
        description: topic.description,
        postCount: topic.postCount,
        followerCount: topic.followerCount,
      })));
    } catch (err: any) {
      console.error('加载热门话题失败：', err);
    }
  };

  /**
   * 加载帖子列表
   */
  const loadPosts = async (isLoadMore = false) => {
    if (isLoadMore) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }

    try {
      // 🚀 调用真实后端 API 获取帖子列表
      const currentPage = isLoadMore ? page : 0;

      // 根据 tab 选择排序规则
      const tab = (activeTab || 'all').toLowerCase();
      // 关注流（使用后端 /community/feed）
      if (tab === 'followed') {
        const PAGE_SIZE = 10;

        let idsSource = followedPostIds;
        if (!isLoadMore && followedPostIds.length === 0) {
          try {
            const feed = await communityService.getUserFeed();
            const ids = Array.from(new Set((feed || [])
              .filter((f: any) => (f.feedType === 'POST' || f.feedType === 'Post') && f.targetId)
              .map((f: any) => Number(f.targetId))
              .filter((id: any) => Number.isFinite(id))));
            setFollowedPostIds(ids);
            setFollowedCursor(0);
            idsSource = ids;
          } catch (e) {
            console.error('加载关注流失败：', e);
          }
        }

        const start = isLoadMore ? followedCursor : 0;
        const end = Math.min(start + PAGE_SIZE, idsSource.length);
        const batchIds = idsSource.slice(start, end);

        if (batchIds.length > 0) {
          const details = await Promise.all(batchIds.map(async (id) => {
            try {
              return await postService.getPostById(id);
            } catch (e) {
              console.warn('获取帖子失败，跳过：', id, e);
              return null;
            }
          }));

          const apiPosts: Post[] = details.filter(Boolean).map((p: any) => ({
            postId: String(p.id),
            authorId: String(p.userId),
            authorName: p.userName || '未知用户',
            authorAvatar: p.userAvatar,
            content: p.content,
            images: p.images || [],
            likeCount: p.likeCount || 0,
            commentCount: p.commentCount || 0,
            isLiked: p.isLiked || false,
            createdAt: p.createTime,
          }));

          if (isLoadMore) {
            setPosts((prev) => [...prev, ...apiPosts]);
          } else {
            setPosts(apiPosts);
          }

          setHasMore(end < idsSource.length);
          setFollowedCursor(end);
        } else {
          if (!isLoadMore) setPosts([]);
          setHasMore(false);
        }

        return; // 关注流已处理
      }

      let sortBy: string | undefined;
      let sortDirection: string | undefined;
      switch (tab) {
        case 'hot':
          sortBy = 'replyCount';
          sortDirection = 'DESC';
          break;
        case 'new':
          sortBy = 'createdAt';
          sortDirection = 'DESC';
          break;
        case 'featured':
          sortBy = 'viewCount';
          sortDirection = 'DESC';
          break;
        default:
          sortBy = 'createdAt';
          sortDirection = 'DESC';
      }

      const pageData = await postService.getPosts({
        page: currentPage,
        size: 10,
        sortBy,
        sortDirection,
      });

      if (pageData) {
        const list = Array.isArray(pageData.content) ? pageData.content : [];
        const apiPosts: Post[] = list.map((p: any) => ({
          postId: String(p.id),
          authorId: String(p.userId),
          authorName: p.userName || '未知用户',
          authorAvatar: p.userAvatar,
          content: p.content,
          images: p.images || [],
          likeCount: p.likeCount || 0,
          commentCount: p.commentCount || 0,
          isLiked: p.isLiked || false,
          createdAt: p.createTime,
        }));

        if (isLoadMore) {
          setPosts((prev) => [...prev, ...apiPosts]);
        } else {
          setPosts(apiPosts);
        }

        // 判断是否还有更多（优先用 last 字段，没有则用条数回退判断）
        if (typeof pageData.last === 'boolean') {
          setHasMore(!pageData.last);
        } else {
          setHasMore(list.length >= 10);
        }
      }
    } catch (err: any) {
      console.error('加载帖子失败：', err);
      toast.error(err.response?.data?.message || '加载帖子失败！😭');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    loadPosts();
  }, [activeTab]);

  // 监听 URL 中的 tab 参数变化，联动筛选
  useEffect(() => {
    const tabFromUrl = (searchParams.get('tab') || 'all').toLowerCase();
    if (tabFromUrl !== activeTab) {
      setActiveTab(tabFromUrl);
      setPage(1);
      setHasMore(true);
      setPosts([]);
      if (tabFromUrl === 'followed') {
        setFollowedCursor(0);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  useEffect(() => {
    loadTags(); // 初始化加载标签
    loadHotTags(); // 加载热门标签
    loadTopics(); // 加载话题列表
    loadHotTopics(); // 加载热门话题
  }, []);

  // ==================== 事件处理 ====================

  /**
   * 打开发布动态弹窗
   */
  const handleOpenPublishModal = () => {
    if (!currentUser) {
      toast.warning('请先登录！😰');
      navigate('/login');
      return;
    }
    setShowPublishModal(true);
    setPublishContent('');
    setPublishImages([]);
    setPublishTagIds([]);
  };

  /**
   * 关闭发布动态弹窗
   */
  const handleClosePublishModal = () => {
    setShowPublishModal(false);
    setPublishContent('');
    setPublishImages([]);
    setPublishTagIds([]);
    setPublishTopicIds([]);
    // 清除草稿
    localStorage.removeItem(DRAFT_KEY);
  };

  /**
   * 发布动态
   */
  const handlePublishPost = async () => {
    if (!publishContent.trim()) {
      toast.warning('请输入内容！😰');
      return;
    }

    setPublishing(true);

    try {
      // 🚀 调用真实后端 API 发布动态（带标签）
      await postService.createPost({
        title: publishContent.substring(0, 50), // 标题取前50字符
        content: publishContent,
        images: publishImages,
        tagIds: publishTagIds, // 🎯 新增：传递标签ID列表
      });

      toast.success('发布成功！🎉');
      // 清除草稿
      localStorage.removeItem(DRAFT_KEY);
      handleClosePublishModal();
      loadPosts(); // 重新加载帖子列表
    } catch (err: any) {
      console.error('发布动态失败：', err);
      toast.error(err.response?.data?.message || '发布动态失败！😭');
    } finally {
      setPublishing(false);
    }
  };

  /**
   * 点赞/取消点赞
   */
  const handleToggleLike = async (post: Post) => {
    try {
      // 乐观更新 UI
      setPosts((prev) =>
        prev.map((p) =>
          p.postId === post.postId
            ? {
                ...p,
                isLiked: !p.isLiked,
                likeCount: p.isLiked ? p.likeCount - 1 : p.likeCount + 1,
              }
            : p
        )
      );

      // 🚀 调用真实后端 API 点赞/取消点赞
      if (post.isLiked) {
        await postService.unlikePost(Number(post.postId));
      } else {
        await postService.likePost(Number(post.postId));
      }
    } catch (err: any) {
      console.error('点赞失败：', err);
      toast.error(err.response?.data?.message || '操作失败！😭');

      // 回滚 UI
      setPosts((prev) =>
        prev.map((p) =>
          p.postId === post.postId
            ? {
                ...p,
                isLiked: post.isLiked,
                likeCount: post.likeCount,
              }
            : p
        )
      );
    }
  };

  /**
   * 打开评论弹窗
   */
  const handleOpenCommentModal = async (post: Post) => {
    // 先校验帖子状态，未审核不允许评论（与后端一致）
    try {
      const detail = await postService.getPostById(Number(post.postId));
      const isAuthor = !!detail && currentUser?.id === detail.authorId;
      if (detail?.status && detail.status !== 'APPROVED' && !isAuthor) {
        toast.info(`该帖子当前为「${detail.status === 'PENDING' ? '待审核' : detail.status === 'REJECTED' ? '未通过' : '非可评论状态'}」，仅作者或管理员可评论。`);
        return;
      }
    } catch (e) {
      // 若详情拉取失败，不阻断弹窗，但后续发布会因后端校验失败而提示
    }

    setCurrentPost(post);
    setShowCommentModal(true);
    setCommentContent('');

    try {
      // 🚀 调用真实后端 API 获取评论列表
      const pageReply = await postService.getReplies(Number(post.postId), { page: 0, size: 50 });

      if (pageReply) {
        const list = Array.isArray(pageReply.content) ? pageReply.content : [];
        const apiComments: Comment[] = list.map((c: any) => ({
          commentId: String(c.id),
          postId: post.postId,
          authorId: String(c.userId),
          authorName: c.userName || '未知用户',
          authorAvatar: c.userAvatar,
          content: c.content,
          createdAt: c.createTime,
        }));

        setComments(apiComments);
      }
    } catch (err: any) {
      console.error('加载评论失败：', err);
      toast.error(err.response?.data?.message || '加载评论失败！😭');
    }
  };

  /**
   * 关闭评论弹窗
   */
  const handleCloseCommentModal = () => {
    setShowCommentModal(false);
    setCurrentPost(null);
    setComments([]);
    setCommentContent('');
  };

  /**
   * 发布评论
   */
  const handlePublishComment = async () => {
    if (!commentContent.trim()) {
      toast.warning('请输入评论内容！😰');
      return;
    }

    if (!currentPost) return;

    setCommenting(true);

    try {
      // 再次兜底校验（避免打开后状态有变化）
      try {
        const detail = await postService.getPostById(Number(currentPost.postId));
        const isAuthor = !!detail && currentUser?.id === detail.authorId;
        if (detail?.status && detail.status !== 'APPROVED' && !isAuthor) {
          toast.warning('该帖子未处于可评论状态，仅作者或管理员可评论。');
          return;
        }
      } catch {}

      // 🚀 调用真实后端 API 发布评论
      await postService.createReply({
        postId: Number(currentPost.postId),
        content: commentContent,
      });

      toast.success('评论成功！💬');
      setCommentContent('');

      // 重新加载评论列表
      handleOpenCommentModal(currentPost);

      // 更新帖子评论数
      setPosts((prev) =>
        prev.map((p) =>
          p.postId === currentPost.postId ? { ...p, commentCount: p.commentCount + 1 } : p
        )
      );
    } catch (err: any) {
      console.error('发布评论失败：', err);
      toast.error(err.response?.data?.message || '发布评论失败！😭');
    } finally {
      setCommenting(false);
    }
  };

  /**
   * 查看帖子详情
   */
  const handleViewPost = (postId: string) => {
    navigate(`/posts/${postId}`);
  };

  /**
   * 加载更多
   */
  const handleLoadMore = () => {
    setPage((prev) => prev + 1);
    loadPosts(true);
  };

  /**
   * 切换标签
   */
  const handleTabChange = (value: string) => {
    setActiveTab(value);
    setPage(1);
    setHasMore(true);
    setPosts([]);
    if (value === 'followed') {
      setFollowedCursor(0);
    }
    setSearchParams(value && value !== 'all' ? { tab: value } : {});
  };

  /**
   * 选择标签筛选
   */
  const handleSelectTag = (tagId: number | null) => {
    setSelectedTagId(tagId);
    setPage(1);
    setHasMore(true);
    setPosts([]);
    loadPosts(); // 立即加载该标签的帖子
  };

  /**
   * 切换发布帖子的标签
   */
  const handleTogglePublishTag = (tagId: number) => {
    setPublishTagIds((prev) => {
      if (prev.includes(tagId)) {
        // 已选中，取消选择
        return prev.filter((id) => id !== tagId);
      } else {
        // 未选中，添加选择（最多10个）
        if (prev.length >= 10) {
          toast.warning('最多只能选择 10 个标签！😰');
          return prev;
        }
        return [...prev, tagId];
      }
    });
  };

  /**
   * 格式化时间
   */
  const formatTime = (time?: string) => {
    if (!time) return '';
    const date = new Date(time);
    const now = new Date();
    const diff = now.getTime() - date.getTime();

    // 1分钟内
    if (diff < 60 * 1000) {
      return '刚刚';
    }

    // 1小时内
    if (diff < 60 * 60 * 1000) {
      const minutes = Math.floor(diff / (60 * 1000));
      return `${minutes}分钟前`;
    }

    // 今天
    if (date.toDateString() === now.toDateString()) {
      return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    }

    // 昨天
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.toDateString() === yesterday.toDateString()) {
      return `昨天 ${date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`;
    }

    // 其他
    return date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });
  };

  // 选择话题
  const [selectedTopicId, setSelectedTopicId] = useState<number | null>(null);

  // ==================== 渲染 ====================

  return (
    <div className="community-page">
      <div className="community-container">
        {/* ==================== 左侧边栏 ==================== */}
        <div className="community-sidebar-left">
          <LeftSidebar
            topics={topics}
            selectedTopicId={selectedTopicId}
            onSelectTopic={setSelectedTopicId}
            isAuthenticated={!!currentUser}
          />
        </div>

        {/* ==================== 主内容区 ==================== */}
        <div className="community-main">
          {/* 顶部操作栏 */}
          <Space style={{ width: '100%', justifyContent: 'space-between', marginBottom: 12 }}>
            <Typography.Title level={4} style={{ margin: 0 }}>校园社区</Typography.Title>
            <Button type="primary" onClick={handleOpenPublishModal}>发布动态</Button>
          </Space>
        {tags.length > 0 && (
          <div style={{ marginBottom: 12 }}>
            <AntTag color={selectedTagId === null ? 'blue' : undefined} style={{ cursor: 'pointer' }} onClick={() => handleSelectTag(null)}>
              全部
            </AntTag>
            {tags.slice(0, 10).map((tag) => (
              <AntTag
                key={tag.id}
                color={selectedTagId === tag.id ? 'blue' : undefined}
                style={{ cursor: 'pointer' }}
                onClick={() => handleSelectTag(tag.id)}
              >
                {tag.name}{tag.hotCount > 0 ? ` ${tag.hotCount}` : ''}
              </AntTag>
            ))}
          </div>
        )}
        <Tabs
          defaultActiveKey="all"
          onChange={handleTabChange}
          items={[
            { key: 'all', label: '全部' },
            { key: 'post', label: '帖子' },
            { key: 'discussion', label: '讨论' },
            { key: 'share', label: '分享' },
          ]}
        />

          {/* ==================== 帖子列表 ==================== */}
          <div className="community-posts">
            {loading ? (
              <Skeleton active />
            ) : posts.length === 0 ? (
              <Empty description="还没有动态" />
            ) : (
              <>
                {posts.map((post) => (
                  <PostCard
                    key={post.postId}
                    post={post}
                    onLike={handleToggleLike}
                    onComment={handleOpenCommentModal}
                    onView={handleViewPost}
                  />
                ))}

              {/* 加载更多 */}
              {hasMore && (
                <div className="community-load-more">
                  <Button onClick={handleLoadMore} loading={loadingMore}>
                    {loadingMore ? '加载中...' : '加载更多'}
                  </Button>
                </div>
              )}

                {!hasMore && (
                  <div className="community-no-more">
                    <p>已经到底啦！😊</p>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* ==================== 右侧边栏 ==================== */}
        <div className="community-sidebar-right">
          <RightSidebar
            hotTopics={topics.filter(t => t.isHot).slice(0, 8)}
            hotTags={tags.slice(0, 12)}
            onSelectTopic={setSelectedTopicId}
            onSelectTag={(tagId) => handleSelectTag(tagId)}
          />
        </div>
      </div>

      {/* ==================== 发布动态弹窗 ==================== */}
      {showPublishModal && (
        <Modal visible={showPublishModal} onClose={handleClosePublishModal} title="✍️ 发布动态" footer={null}>
          <div className="publish-modal">
            {/* Markdown 编辑器 */}
            <MarkdownEditor
              value={publishContent}
              onChange={setPublishContent}
              placeholder="分享你的生活... 支持 Markdown 语法哦！✨"
              maxLength={5000}
              minHeight={200}
              showToolbar={true}
              showEmojiPicker={true}
            />

            {/* 标签选择区域 */}
            {tags.length > 0 && (
              <div className="publish-modal__tags">
                <div className="publish-modal__tags-header">
                  <span className="publish-modal__tags-title">🏷️ 选择标签</span>
                  <span className="publish-modal__tags-hint">（最多选择10个，已选{publishTagIds.length}个）</span>
                </div>
                <div className="publish-modal__tags-list">
                  {tags.slice(0, 20).map((tag) => (
                    <button
                      key={tag.id}
                      type="button"
                      className={`publish-tag-item ${publishTagIds.includes(tag.id) ? 'publish-tag-item--active' : ''}`}
                      onClick={() => handleTogglePublishTag(tag.id)}
                    >
                      {tag.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="publish-modal__footer">
              <Button onClick={handleClosePublishModal}>取消</Button>
              <Button
                type="primary"
                onClick={handlePublishPost}
                loading={publishing}
                disabled={!publishContent.trim()}
              >
                {publishing ? '发布中...' : '发布'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* ==================== 评论弹窗 ==================== */}
      {showCommentModal && currentPost && (
        <Modal onClose={handleCloseCommentModal} title="💬 评论">
          <div className="comment-modal">
            {/* 评论列表 */}
            <div className="comment-modal__list">
              {comments.length === 0 ? (
                <div className="comment-modal__empty">还没有评论，快来抢沙发吧！</div>
              ) : (
                comments.map((comment) => (
                  <div key={comment.commentId} className="comment-item">
                    <div className="comment-item__avatar">
                      {comment.authorAvatar ? (
                        <img src={comment.authorAvatar} alt={comment.authorName} />
                      ) : (
                        <span>👤</span>
                      )}
                    </div>
                    <div className="comment-item__content">
                      <div className="comment-item__header">
                        <span className="comment-item__name">{comment.authorName}</span>
                        <span className="comment-item__time">{formatTime(comment.createdAt)}</span>
                      </div>
                      <p className="comment-item__text">{comment.content}</p>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* 评论输入框 */}
            <div className="comment-modal__input">
              <Input
                type="text"
                size="large"
                placeholder="说点什么..."
                value={commentContent}
                onChange={(e) => setCommentContent(e.target.value)}
                maxLength={200}
              />
              <Button
                type="primary"
                size="large"
                onClick={handlePublishComment}
                loading={commenting}
                disabled={!commentContent.trim()}
              >
                {commenting ? '发送中...' : '发送'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default Community;
