/**
 * 社区左侧边栏 - Linux.do 风格导航
 * @author BaSui 😎
 * @description 话题分类、个人导航、资源分类
 */

import React from 'react';
import { NavLink } from 'react-router-dom';
import type { Topic } from '@campus/shared/services/topic';
import './LeftSidebar.css';

interface LeftSidebarProps {
  topics: Topic[];
  selectedTopicId: number | null;
  onSelectTopic: (topicId: number | null) => void;
  isAuthenticated: boolean;
}

const LeftSidebar: React.FC<LeftSidebarProps> = ({
  topics,
  selectedTopicId,
  onSelectTopic,
  isAuthenticated,
}) => {
  // 快捷导航项
  const quickNavItems = [
    { icon: '🏠', label: '全部话题', key: 'all', to: '/community', onClick: () => onSelectTopic(null) },
    { icon: '🔥', label: '热门', key: 'hot', to: '/community?tab=hot' },
    { icon: '📝', label: '最新', key: 'new', to: '/community?tab=new' },
    { icon: '📌', label: '精华', key: 'featured', to: '/community?tab=featured' },
  ];

  // 用户导航项（需要登录）
  const userNavItems = isAuthenticated
    ? [
        { icon: '⭐', label: '我的关注', to: '/community?tab=followed' },
        { icon: '📬', label: '我的帖子', to: '/profile/posts' },
        { icon: '💬', label: '我的评论', to: '/profile/comments' },
        { icon: '🔖', label: '我的收藏', to: '/profile/favorites' },
      ]
    : [];

  // 资源导航项
  const resourceNavItems = [
    { icon: '🛍️', label: '商品市场', to: '/goods' },
    { icon: '🎉', label: '校园活动', to: '/events' },
    { icon: '🎓', label: '学习资源', to: '/resources' },
  ];

  return (
    <aside className="left-sidebar">
      {/* 快捷导航 */}
      <section className="sidebar-section">
        <div className="sidebar-section__title">快速导航</div>
        <nav className="sidebar-nav">
          {quickNavItems.map((item) => (
            <NavLink
              key={item.key}
              to={item.to as string}
              className={`sidebar-nav__item ${item.key === 'all' && selectedTopicId === null ? 'active' : ''}`}
              onClick={item.onClick}
            >
              <span className="sidebar-nav__icon">{item.icon}</span>
              <span className="sidebar-nav__label">{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </section>

      {/* 话题分类 */}
      {topics.length > 0 && (
        <section className="sidebar-section">
          <div className="sidebar-section__title">话题分类</div>
          <nav className="sidebar-nav">
            {topics.slice(0, 15).map((topic) => (
              <button
                key={topic.id}
                className={`sidebar-nav__item ${selectedTopicId === topic.id ? 'active' : ''}`}
                onClick={() => onSelectTopic(topic.id)}
              >
                <span className="sidebar-nav__icon">{topic.isHot ? '🔥' : '💬'}</span>
                <span className="sidebar-nav__label">{topic.name}</span>
                {topic.postCount > 0 && (
                  <span className="sidebar-nav__count">{topic.postCount}</span>
                )}
              </button>
            ))}
          </nav>
        </section>
      )}

      {/* 个人导航（需要登录） */}
      {isAuthenticated && userNavItems.length > 0 && (
        <section className="sidebar-section">
          <div className="sidebar-section__title">我的</div>
          <nav className="sidebar-nav">
            {userNavItems.map((item, index) => (
              <NavLink
                key={index}
                to={item.to as string}
                className="sidebar-nav__item"
              >
                <span className="sidebar-nav__icon">{item.icon}</span>
                <span className="sidebar-nav__label">{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </section>
      )}

      {/* 资源导航 */}
      <section className="sidebar-section">
        <div className="sidebar-section__title">更多</div>
        <nav className="sidebar-nav">
          {resourceNavItems.map((item, index) => (
            <NavLink
              key={index}
              to={item.to as string}
              className="sidebar-nav__item"
            >
              <span className="sidebar-nav__icon">{item.icon}</span>
              <span className="sidebar-nav__label">{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </section>
    </aside>
  );
};

export default LeftSidebar;
