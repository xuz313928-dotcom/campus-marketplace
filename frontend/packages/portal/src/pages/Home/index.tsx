import React from 'react';
import Hero from './Hero';
import HotGoods from './HotGoods';
import Categories from './Categories';

const Home: React.FC = () => {
  return (
    <div>
      <Hero />
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '0 12px 16px' }}>
        <Categories />
        <HotGoods />
      </div>
    </div>
  );
};

export default Home;
