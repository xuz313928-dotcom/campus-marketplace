/**
 * 旋转验证码组件 - 转出正确角度！🔄✨
 * @author BaSui 😎
 * @date 2025-11-10
 */

import React, { useState, useEffect, useRef } from 'react';
import { apiClient } from '../../utils/apiClient';
import './RotateCaptcha.css';

export interface RotateCaptchaProps {
  /** 验证成功回调 */
  onSuccess?: (rotateId: string, angle: number) => void;
  /** 验证失败回调 */
  onFail?: () => void;
  /** 自定义类名 */
  className?: string;
  /** 提示文字 */
  text?: string;
}

interface RotateCaptchaData {
  rotateId: string;
  originalImage: string;
  rotatedImage: string;
  expiresIn: number;
}

export const RotateCaptcha: React.FC<RotateCaptchaProps> = ({
  onSuccess,
  onFail,
  className = '',
  text = '拖动滑块旋转图片',
}) => {
  const [captchaData, setCaptchaData] = useState<RotateCaptchaData | null>(null);
  const [currentAngle, setCurrentAngle] = useState(0);
  const [isRotating, setIsRotating] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isFailed, setIsFailed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [startX, setStartX] = useState(0);
  const sliderRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  // 生成旋转验证码
  const generateCaptcha = async () => {
    try {
      setIsLoading(true);
      const response = await apiClient.get('/api/captcha/rotate');
      
      if (response.data.code === 200 && response.data.data) {
        setCaptchaData(response.data.data);
        setCurrentAngle(0);
        setIsSuccess(false);
        setIsFailed(false);
        console.log('✅ [RotateCaptcha] 验证码生成成功');
      }
    } catch (error) {
      console.error('❌ [RotateCaptcha] 生成验证码失败:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // 组件挂载时生成验证码
  useEffect(() => {
    generateCaptcha();
  }, []);

  // 开始旋转
  const handleMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (isSuccess || !captchaData || !trackRef.current) return;
    setIsRotating(true);
    setStartX(event.clientX);
  };

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (isSuccess || !captchaData || !trackRef.current || !touch) return;
    setIsRotating(true);
    setStartX(touch.clientX);
  };

  // 旋转中
  useEffect(() => {
    if (!isRotating) return;

    const handleMouseMove = (event: MouseEvent) => {
      const track = trackRef.current;
      if (!track) return;

      const trackWidth = track.offsetWidth;
      const distance = event.clientX - startX;
      
      // 计算旋转角度（滑动整个轨道 = 360度）
      const angle = Math.round((distance / trackWidth) * 360);
      setCurrentAngle((angle + 360) % 360);
    };

    const handleTouchMove = (event: TouchEvent) => {
      const track = trackRef.current;
      const touch = event.touches[0];
      if (!track || !touch) return;

      const trackWidth = track.offsetWidth;
      const distance = touch.clientX - startX;
      
      const angle = Math.round((distance / trackWidth) * 360);
      setCurrentAngle((angle + 360) % 360);
    };

    const handleMouseUp = async () => {
      setIsRotating(false);
      await verifyRotation();
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('touchmove', handleTouchMove);
    document.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('touchend', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('touchend', handleMouseUp);
    };
  }, [isRotating, startX, captchaData]);

  // 🎯 收集旋转数据（不调用后端验证，留给登录接口验证）
  //
  // 🔧 BaSui 修复 (2025-11-11)：
  // 问题：前端验证后Redis中的验证码被删除，登录时无法再次验证
  // 方案：前端只收集数据（rotateId + angle），真正验证由登录接口执行
  const verifyRotation = async () => {
    if (!captchaData || isSuccess) return;

    // 🎯 角度转换逻辑：
    // 后端逻辑：
    // 1. 生成原始图片（0度）
    // 2. 将图片旋转 targetAngle 度（如 120度）
    // 3. 返回：原始图片（0度）+ 旋转后的图片（120度）
    // 4. 用户需要将旋转后的图片旋转回 0度
    // 5. 后端验证：Math.abs(targetAngle - userAngle) <= 10
    //
    // 前端逻辑：
    // 1. 用户拖动滑块，图片旋转 currentAngle 度（顺时针）
    // 2. 如果用户旋转到和参考图一致，说明：
    //    - 后端旋转了 targetAngle 度（如 120度）
    //    - 用户旋转了 currentAngle 度（如 240度）
    //    - 图片最终角度 = targetAngle + currentAngle = 120 + 240 = 360 = 0度
    // 3. 所以：currentAngle = 360 - targetAngle
    // 4. 反推：targetAngle = 360 - currentAngle
    //
    // 因此，前端应该发送：(360 - currentAngle) % 360

    const angleToSend = (360 - currentAngle) % 360;

    // ✅ 简单的前端角度校验（允许一定误差，给用户反馈）
    // 注意：这不是真实验证，只是UI反馈，真实验证在后端
    const isLikelyCorrect = currentAngle > 10; // 简单判断：至少旋转了10度

    if (isLikelyCorrect) {
      console.log('✅ [RotateCaptcha] 角度已记录，等待后端验证:', {
        rotateId: captchaData.rotateId,
        用户旋转角度: currentAngle,
        发送角度: angleToSend,
      });
      setIsSuccess(true);
      onSuccess?.(captchaData.rotateId, angleToSend);
    } else {
      console.log('❌ [RotateCaptcha] 角度太小，请重新旋转');
      setIsFailed(true);
      onFail?.();

      // 1.5秒后重置
      setTimeout(() => {
        resetCaptcha();
      }, 1500);
    }
  };

  // 重置验证码
  const resetCaptcha = () => {
    setCurrentAngle(0);
    setIsSuccess(false);
    setIsFailed(false);
    generateCaptcha();
  };

  // 计算滑块位置（基于当前角度）
  const track = trackRef.current;
  const sliderPosition = track
    ? (currentAngle / 360) * (track.offsetWidth - 50)
    : 0;

  return (
    <div className={`rotate-captcha ${className}`}>
      {/* 图片区域 */}
      <div className="rotate-captcha__image-container">
        {isLoading ? (
          <div className="rotate-captcha__loading">加载中...</div>
        ) : captchaData ? (
          <>
            {/* 原始图片（参考） */}
            <div className="rotate-captcha__original">
              <img src={captchaData.originalImage} alt="原始图片" />
              <div className="rotate-captcha__label">参考图</div>
            </div>

            {/* 旋转图片 */}
            <div className="rotate-captcha__rotated">
              <img
                src={captchaData.rotatedImage}
                alt="旋转图片"
                style={{
                  transform: `rotate(${currentAngle}deg)`,
                }}
              />
              <div className="rotate-captcha__angle">{currentAngle}°</div>
            </div>
          </>
        ) : (
          <div className="rotate-captcha__error">加载失败</div>
        )}
      </div>

      {/* 滑动轨道 */}
      <div className="rotate-captcha__track" ref={trackRef}>
        <div className="rotate-captcha__progress" style={{ width: `${sliderPosition + 50}px` }} />
        
        <span className="rotate-captcha__text">
          {isSuccess ? '✅ 验证成功' : isFailed ? '❌ 验证失败，请重试' : text}
        </span>

        <div
          className={`rotate-captcha__slider ${isSuccess ? 'rotate-captcha__slider--success' : ''} ${isFailed ? 'rotate-captcha__slider--failed' : ''}`}
          ref={sliderRef}
          style={{ left: `${sliderPosition}px` }}
          onMouseDown={handleMouseDown}
          onTouchStart={handleTouchStart}
        >
          {isSuccess ? '✓' : '↔'}
        </div>
      </div>

      {/* 刷新按钮 */}
      <button
        type="button"
        className="rotate-captcha__refresh"
        onClick={resetCaptcha}
        disabled={isLoading}
        title="刷新验证码"
      >
        🔄
      </button>
    </div>
  );
};

export default RotateCaptcha;
