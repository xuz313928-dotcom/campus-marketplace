import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceShowcase} from '../src/lib/showcase-motion.mjs';
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,`${actual} should be near ${expected}`);
const travel=(intervals,position=0,cycle=1000,speed=64)=>intervals.reduce((current,elapsed)=>advanceShowcase(current,elapsed,cycle,speed),position);

test('30、60、144Hz 与不等长帧在相同时间内前进相同距离',()=>{
 for(const frames of [30,60,144])near(travel(Array(frames).fill(1000/frames)),64);
 near(travel([10,20,30,40,50,60,40,50,60,40,50,60,40,50,60,40,50,60,40,50,50,50]),64);
});
test('每帧0.444…px连续累计，不逐帧取整丢失运动',()=>{
 const elapsed=1000/144;
 near(advanceShowcase(0,elapsed,1000),4/9);
 near(travel(Array(1440).fill(elapsed)),640);
});
test('跨循环接缝和多圈位置保留余数，不在边界停顿',()=>{
 near(advanceShowcase(99.5,50,100),2.7);
 near(advanceShowcase(350,0,100),50);
 near(advanceShowcase(0.25,64,0.5),0.346);
 near(advanceShowcase(100,0,100),0);
});
test('负位置规范化到正向循环，整圈结果为零',()=>{
 near(advanceShowcase(-20,0,100),80);
 near(advanceShowcase(-220,50,100),83.2);
 assert.equal(advanceShowcase(-200,0,100),0);
});
test('负时间不倒退，长间隔最多推进4.096px',()=>{
 assert.equal(advanceShowcase(12,-20,1000),12);
 near(advanceShowcase(12,64,1000),16.096);
 near(advanceShowcase(12,1000,1000),16.096);
 near(advanceShowcase(12,60_000,1000),16.096);
});
test('没有循环距离时保持原位置，单卡不运动也不归一化',()=>{
 for(const cycle of [0,-1])for(const position of [-15,0,350])assert.equal(advanceShowcase(position,1000,cycle),position);
});

test('自定义48px/s仍按elapsed累计，保持跨界和长间隔上限',()=>{
 for(const frames of [30,60,144])near(travel(Array(frames).fill(1000/frames),0,1000,48),48);
 near(advanceShowcase(99.5,50,100,48),1.9);
 near(advanceShowcase(12,60_000,1000,48),15.072);
 near(advanceShowcase(advanceShowcase(20,50,1000,48),50,1000,64),25.6);
});
