import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store';
import './ShortcutGrid.css';

export interface ShortcutItem {
  label: string;
  path: string;
  icon: ReactNode;
  auth?: boolean;
}

export const ShortcutGrid = ({ items }: { items: ShortcutItem[] }) => {
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  return (
    <div className="shortcut-grid">
      {items.map((item) => (
        <button
          key={item.path + item.label}
          type="button"
          onClick={() => navigate(item.auth && !isAuthenticated ? '/login' : item.path)}
        >
          <span className="shortcut-grid__icon">{item.icon}</span>
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
};
