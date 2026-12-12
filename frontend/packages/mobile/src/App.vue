<script>
import {installNavigationRecovery} from './web/navigation-runtime.mjs';
import {mountWebShell} from '@campus/web-bootstrap';
export default {
  onLaunch() {
    // #ifdef H5
    if (import.meta.env.VITE_WEB_PORTAL === 'true') {
      const recovery=installNavigationRecovery();
      const rootEntry=!window.location.hash||window.location.hash==='#'||window.location.hash==='#/';
      if(rootEntry)window.history.replaceState(window.history.state,'','#/pages/home/index');
      try {
        mountWebShell();
      } catch (error) {
        const path=window.location.hash.replace(/^#/, '')||'/pages/home/index';
        if(!recovery.recover(error,path))uni.showToast({title:'页面资源加载失败，请刷新重试',icon:'none'});
      }
    }
    else {document.documentElement.classList.add('campus-mobile');import('./web/editorial-motion.mjs').then(({installEditorialMotion})=>installEditorialMotion(window));import('./lib/site-presentation').then(async ({loadSitePresentation,applySiteHead}) => {await loadSitePresentation();applySiteHead();});}
    // #endif
  }
};
</script>
<style>
@import '../../../shared/brand.css';
@import './styles/app.css';
@import './styles/market.css';
@import '../../../shared/fields.css';
@import './styles/customer-pages.css';
/* #ifdef H5 */
@import './styles/scroll-reveal.css';
@import './styles/tabbar.css';
@import './styles/mobile.css';
@import './styles/comfort.css';
@import './styles/dialogs.css';
@import './styles/reference.css';
@import './styles/reference-home.css';
@import './styles/reference-interiors.css';
@import './styles/account-pages.css';
@import './styles/account-details.css';
@import './styles/compose.css';
@import './styles/checkout.css';
@import './styles/interior-flow.css';
/* #endif */
</style>
