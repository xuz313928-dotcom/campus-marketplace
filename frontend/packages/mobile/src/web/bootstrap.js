import { createApp } from 'vue';
import DesktopShell from './DesktopShell.vue';
import './desktop.css';
import './brand.css';
import './theme.css';
import './department.css';
import './interior.css';
import './pages.css';
import './desktop-system.css';
import './depop-web.css';
import './responsive-web.css';
import './goods-detail.css';
import './community-forum.css';
import './messages.css';
import './reservation-detail.css';
import './orders-journal.css';
import './customer-pages.css';
import './assistant-chat.css';
import './comfort.css';
import './catalogue.css';
import './personal-home.css';
export function mountWebShell(){
  if(document.getElementById('campus-desktop-shell'))return;
  document.documentElement.classList.add('campus-web');
  if('scrollRestoration' in window.history)window.history.scrollRestoration='manual';
  const resetScroll=()=>window.scrollTo({left:0,top:0,behavior:'auto'});
  resetScroll();
  // The UniApp root holds page content; shell tools and footer do not reserve a second viewport.
  const content=document.getElementById('app');
  content?.setAttribute('role','main');
  content?.setAttribute('tabindex','-1');
  content?.setAttribute('aria-label','主要内容');
  const host=document.createElement('div');
  host.id='campus-desktop-shell';
  document.body.appendChild(host);
  createApp(DesktopShell).mount(host);
  requestAnimationFrame(()=>requestAnimationFrame(resetScroll));
}
