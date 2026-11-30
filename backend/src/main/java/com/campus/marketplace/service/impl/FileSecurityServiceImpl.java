package com.campus.marketplace.service.impl;

import com.campus.marketplace.service.FileSecurityService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;

/**
 * 文件安全检查服务实现类
 * 
 * 提供文件上传前的安全验证功能
 * 
 * @author BaSui 😎
 * @date 2025-11-03
 */
@Slf4j
@Service
public class FileSecurityServiceImpl implements FileSecurityService {

    // 允许的图片类型
    private static final Set<String> ALLOWED_IMAGE_TYPES = Set.of(
        "image/jpeg", "image/jpg", "image/png", "image/gif", "image/webp", "image/bmp"
    );

    // 允许的文档类型
    private static final Set<String> ALLOWED_DOCUMENT_TYPES = Set.of(
        "application/pdf",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // .docx
        "application/vnd.ms-excel",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", // .xlsx
        "text/plain"
    );

    // 文件扩展名与MIME类型映射表
    private static final Map<String, String> EXTENSION_MIME_MAP = new HashMap<>();
    
    static {
        // 图片类型映射
        EXTENSION_MIME_MAP.put("mp4", "video/mp4");
        EXTENSION_MIME_MAP.put("jpg", "image/jpeg");
        EXTENSION_MIME_MAP.put("jpeg", "image/jpeg");
        EXTENSION_MIME_MAP.put("png", "image/png");
        EXTENSION_MIME_MAP.put("gif", "image/gif");
        EXTENSION_MIME_MAP.put("webp", "image/webp");
        EXTENSION_MIME_MAP.put("bmp", "image/bmp");
        
        // 文档类型映射
        EXTENSION_MIME_MAP.put("pdf", "application/pdf");
        EXTENSION_MIME_MAP.put("doc", "application/msword");
        EXTENSION_MIME_MAP.put("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
        EXTENSION_MIME_MAP.put("xls", "application/vnd.ms-excel");
        EXTENSION_MIME_MAP.put("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        EXTENSION_MIME_MAP.put("txt", "text/plain");
    }

    // 危险的文件名字符
    private static final Set<String> DANGEROUS_PATTERNS = Set.of(
        "..", "/", "\\", ":", "*", "?", "\"", "<", ">", "|", "\0"
    );

    // 文件魔数（Magic Number）映射表 - 用于验证文件真实类型
    private static final Map<String, String> MAGIC_NUMBER_MAP = new HashMap<>();
    
    static {
        // JPEG: FF D8 FF (前3字节)
        MAGIC_NUMBER_MAP.put("FFD8FF", "image/jpeg");
        
        // PNG: 89 50 4E 47 (前4字节)
        MAGIC_NUMBER_MAP.put("89504E47", "image/png");
        
        // GIF: 47 49 46 38 (前4字节，GIF8)
        MAGIC_NUMBER_MAP.put("47494638", "image/gif");
        
        // PDF: 25 50 44 46 (前4字节，%PDF)
        MAGIC_NUMBER_MAP.put("25504446", "application/pdf");
        
        // WEBP: 52 49 46 46 (前4字节，RIFF)
        // 注意：WEBP的完整魔数是 RIFF....WEBP，这里只检查RIFF
        MAGIC_NUMBER_MAP.put("52494646", "image/webp");
        
        // BMP: 42 4D (前2字节，BM)
        MAGIC_NUMBER_MAP.put("424D", "image/bmp");
    }

    @Override
    public void validateFileType(MultipartFile file) {
        String contentType = file.getContentType();
        
        if (contentType == null || contentType.trim().isEmpty()) {
            log.warn("文件类型为空: {}", file.getOriginalFilename());
            throw new IllegalArgumentException("无法识别的文件类型");
        }

        boolean isAllowed = ALLOWED_IMAGE_TYPES.contains(contentType) 
            || ALLOWED_DOCUMENT_TYPES.contains(contentType) || "video/mp4".equals(contentType);

        if (!isAllowed) {
            log.warn("不支持的文件类型: {}, 文件名: {}", contentType, file.getOriginalFilename());
            throw new IllegalArgumentException("不支持的文件类型: " + contentType);
        }

        log.debug("文件类型验证通过: {}", contentType);
    }

    @Override
    public void validateFileSize(MultipartFile file, long maxSize) {
        long fileSize = file.getSize();
        
        if (fileSize > maxSize) {
            log.warn("文件大小超过限制: {} > {}, 文件名: {}", 
                fileSize, maxSize, file.getOriginalFilename());
            throw new IllegalArgumentException(
                String.format("文件大小超过限制: %.2fMB (最大允许: %.2fMB)", 
                    fileSize / 1024.0 / 1024.0, 
                    maxSize / 1024.0 / 1024.0)
            );
        }

        log.debug("文件大小验证通过: {} 字节", fileSize);
    }

    @Override
    public void validateFileName(MultipartFile file) {
        String fileName = file.getOriginalFilename();
        
        if (fileName == null || fileName.trim().isEmpty()) {
            log.warn("文件名为空");
            throw new IllegalArgumentException("文件名不能为空");
        }

        // 检查危险字符
        for (String pattern : DANGEROUS_PATTERNS) {
            if (fileName.contains(pattern)) {
                log.warn("文件名包含非法字符: {}, 文件名: {}", pattern, fileName);
                throw new IllegalArgumentException("文件名包含非法字符: " + pattern);
            }
        }

        // 检查文件名长度
        if (fileName.length() > 255) {
            log.warn("文件名过长: {} 字符", fileName.length());
            throw new IllegalArgumentException("文件名长度不能超过255个字符");
        }

        log.debug("文件名验证通过: {}", fileName);
    }

    @Override
    public void validateNotEmpty(MultipartFile file) {
        if (file.isEmpty() || file.getSize() == 0) {
            log.warn("文件为空: {}", file.getOriginalFilename());
            throw new IllegalArgumentException("文件不能为空");
        }

        log.debug("文件非空验证通过: {} 字节", file.getSize());
    }

    @Override
    public void validateExtensionMatchesMimeType(MultipartFile file) {
        String fileName = file.getOriginalFilename();
        String contentType = file.getContentType();

        if (fileName == null || contentType == null) {
            log.warn("文件名或MIME类型为空");
            throw new IllegalArgumentException("无效的文件信息");
        }

        // 获取文件扩展名
        String extension = getFileExtension(fileName);
        if (extension.isEmpty()) {
            log.warn("文件没有扩展名: {}", fileName);
            throw new IllegalArgumentException("文件必须有扩展名");
        }

        // 查找扩展名对应的MIME类型
        String expectedMimeType = EXTENSION_MIME_MAP.get(extension.toLowerCase());
        if (expectedMimeType == null) {
            log.warn("未知的文件扩展名: {}", extension);
            throw new IllegalArgumentException("不支持的文件扩展名: " + extension);
        }

        // 验证MIME类型是否匹配
        if (!expectedMimeType.equalsIgnoreCase(contentType)) {
            log.warn("文件扩展名与MIME类型不匹配: 扩展名={}, 期望MIME={}, 实际MIME={}", 
                extension, expectedMimeType, contentType);
            throw new IllegalArgumentException(
                "文件扩展名与实际类型不匹配: " + extension + " vs " + contentType
            );
        }

        log.debug("扩展名与MIME类型验证通过: {} -> {}", extension, contentType);
    }

    @Override
    public void performSecurityCheck(MultipartFile file) {
        log.info("开始执行文件安全检查: {}", file.getOriginalFilename());

        // 1. 验证文件非空
        validateNotEmpty(file);

        // 2. 验证文件名安全
        validateFileName(file);

        // 3. 验证文件类型
        validateFileType(file);

        // 4. 验证扩展名与MIME类型匹配
        validateExtensionMatchesMimeType(file);

        log.info("文件安全检查全部通过: {}", file.getOriginalFilename());
    }

    @Override
    public String calculateFileHash(MultipartFile file) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] fileBytes = file.getBytes();
            byte[] hashBytes = digest.digest(fileBytes);
            
            // 转换为十六进制字符串
            StringBuilder hexString = new StringBuilder();
            for (byte b : hashBytes) {
                String hex = String.format("%02x", b);
                hexString.append(hex);
            }
            
            String hash = hexString.toString();
            log.debug("计算文件哈希成功: {} -> {}", file.getOriginalFilename(), hash);
            return hash;
            
        } catch (Exception e) {
            log.error("计算文件哈希失败: {}", file.getOriginalFilename(), e);
            throw new RuntimeException("计算文件哈希失败", e);
        }
    }

    @Override
    public String scanForVirus(MultipartFile file) {
        // 文件类型/文件头检查不能证明无病毒；未接入引擎时如实记录未扫描。
        return "UNSCANNED";
    }

    @Override
    public void validateFileMagicNumber(MultipartFile file) {
        try {
            String fileName = file.getOriginalFilename();
            String contentType = file.getContentType();
            
            if (fileName == null || contentType == null) {
                log.warn("文件名或MIME类型为空");
                throw new IllegalArgumentException("无效的文件信息");
            }

            if ("video/mp4".equals(contentType)) {
                try (var input = file.getInputStream()) {
                    byte[] header = input.readNBytes(32);
                    String signature = header.length >= 12 ? new String(header, 4, 4, java.nio.charset.StandardCharsets.US_ASCII) : "";
                    String brand = header.length >= 12 ? new String(header, 8, 4, java.nio.charset.StandardCharsets.US_ASCII) : "";
                    if (!signature.equals("ftyp") || !java.util.Set.of("isom","iso2","mp41","mp42","avc1","M4V ","MSNV").contains(brand))
                        throw new IllegalArgumentException("请选择有效的 MP4 视频（建议 H.264 编码）");
                }
                return;
            }

            // 读取文件的前8个字节（足够识别大多数文件类型）
            byte[] fileHeader = new byte[8];
            int bytesRead = file.getInputStream().read(fileHeader);
            
            if (bytesRead < 2) {
                log.warn("文件太小，无法读取魔数: {}", fileName);
                throw new IllegalArgumentException("文件太小，无法验证文件类型");
            }

            // 将字节数组转换为十六进制字符串
            String magicNumber = bytesToHex(fileHeader, bytesRead);
            log.debug("文件魔数: {} -> {}", fileName, magicNumber);

            // 匹配魔数
            String detectedMimeType = detectMimeTypeByMagicNumber(magicNumber);
            
            if (detectedMimeType == null) {
                // 如果无法识别魔数，记录警告但不阻止（避免误拦）
                log.warn("无法识别文件魔数: {} -> {}", fileName, magicNumber);
                return;
            }

            // 验证魔数是否与声明的MIME类型匹配
            if (!detectedMimeType.equalsIgnoreCase(contentType)) {
                log.warn("文件魔数与声明的MIME类型不匹配: 文件={}, 魔数={}, 检测类型={}, 声明类型={}",
                    fileName, magicNumber, detectedMimeType, contentType);
                throw new IllegalArgumentException(
                    String.format("文件内容与声明类型不匹配：检测为 %s，声明为 %s", 
                        detectedMimeType, contentType)
                );
            }

            log.debug("文件魔数验证通过: {} -> {}", fileName, detectedMimeType);
            
        } catch (IllegalArgumentException e) {
            // 重新抛出业务异常
            throw e;
        } catch (Exception e) {
            log.error("文件魔数验证失败: {}", file.getOriginalFilename(), e);
            throw new RuntimeException("文件魔数验证失败", e);
        }
    }

    /**
     * 获取文件扩展名
     * 
     * @param fileName 文件名
     * @return 扩展名（不包含点号），如果没有扩展名则返回空字符串
     */
    private String getFileExtension(String fileName) {
        if (fileName == null || fileName.isEmpty()) {
            return "";
        }
        
        int lastDotIndex = fileName.lastIndexOf('.');
        if (lastDotIndex > 0 && lastDotIndex < fileName.length() - 1) {
            return fileName.substring(lastDotIndex + 1);
        }
        
        return "";
    }

    /**
     * 将字节数组转换为十六进制字符串
     * 
     * @param bytes 字节数组
     * @param length 有效字节长度
     * @return 十六进制字符串（大写）
     */
    private String bytesToHex(byte[] bytes, int length) {
        StringBuilder hexString = new StringBuilder();
        for (int i = 0; i < length; i++) {
            String hex = String.format("%02X", bytes[i]);
            hexString.append(hex);
        }
        return hexString.toString();
    }

    /**
     * 根据魔数检测MIME类型
     * 
     * @param magicNumber 文件魔数（十六进制字符串）
     * @return 检测到的MIME类型，如果无法识别则返回null
     */
    private String detectMimeTypeByMagicNumber(String magicNumber) {
        if (magicNumber == null || magicNumber.isEmpty()) {
            return null;
        }

        // 遍历魔数映射表，匹配前缀
        for (Map.Entry<String, String> entry : MAGIC_NUMBER_MAP.entrySet()) {
            String magic = entry.getKey();
            String mimeType = entry.getValue();
            
            // 检查魔数是否以该特征开头
            if (magicNumber.startsWith(magic)) {
                return mimeType;
            }
        }

        return null;
    }

    /**
     * 验证图片尺寸是否在限制范围内
     *
     * @param file 待验证的图片文件
     * @param maxWidth 最大宽度（像素）
     * @param maxHeight 最大高度（像素）
     * @throws IllegalArgumentException 如果图片尺寸超过限制或无法读取图片
     */
    @Override
    public void validateImageDimensions(MultipartFile file, int maxWidth, int maxHeight) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("文件不能为空");
        }

        String contentType = file.getContentType();
        if (contentType == null || !ALLOWED_IMAGE_TYPES.contains(contentType)) {
            log.warn("非图片文件，跳过尺寸验证: {}", contentType);
            return; // 非图片文件，跳过尺寸验证
        }

        try {
            // 使用 ImageIO 读取图片尺寸
            java.awt.image.BufferedImage image = javax.imageio.ImageIO.read(file.getInputStream());

            if (image == null) {
                log.warn("无法读取图片尺寸: {}", file.getOriginalFilename());
                throw new IllegalArgumentException("无法读取图片，文件可能已损坏");
            }

            int width = image.getWidth();
            int height = image.getHeight();

            log.debug("图片尺寸: {}x{}, 文件名: {}", width, height, file.getOriginalFilename());

            // 验证尺寸是否超过限制
            if (width > maxWidth || height > maxHeight) {
                log.warn("图片尺寸超过限制: {}x{} > {}x{}, 文件名: {}",
                        width, height, maxWidth, maxHeight, file.getOriginalFilename());
                throw new IllegalArgumentException(
                        String.format("图片尺寸超过限制：%dx%d（最大允许：%dx%d）",
                                width, height, maxWidth, maxHeight)
                );
            }

            log.debug("图片尺寸验证通过: {}x{}", width, height);

        } catch (IllegalArgumentException e) {
            // 重新抛出业务异常
            throw e;
        } catch (Exception e) {
            log.error("图片尺寸验证失败: {}", file.getOriginalFilename(), e);
            throw new IllegalArgumentException("无法验证图片尺寸：" + e.getMessage());
        }
    }
}
