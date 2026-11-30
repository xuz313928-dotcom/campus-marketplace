package com.campus.marketplace.service.algorithm;
import com.campus.marketplace.common.entity.AssistantModelConfig;
import com.campus.marketplace.common.exception.*;
import com.campus.marketplace.repository.AssistantModelConfigRepository;
import com.campus.marketplace.service.meetup.CreditPolicy;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.*;
import java.util.*;
@Service @RequiredArgsConstructor
public class AssistantConfigurationService {
    private final AssistantModelConfigRepository repository;
    private final AssistantSecretCipher cipher;
    private final AlgorithmProperties properties;
    private final CreditPolicy clock;
    public record Update(String expectedRevision,String providerName,String endpoint,String model,String apiKey,boolean jsonMode){
        @Override public String toString(){return "AssistantConfigurationUpdate[credentials=REDACTED]";}
    }
    public record TestTicket(String revision,String attempt,AssistantModelSettings settings){
        @Override public String toString(){return "AssistantConfigurationTest[credentials=REDACTED]";}
    }
    @Transactional(readOnly=true)
    public Map<String,Object> read(){
        AssistantModelConfig active=repository.findById("ACTIVE").orElse(null),draft=repository.findById("DRAFT").orElse(null);
        Map<String,Object> result=new LinkedHashMap<>();
        result.put("active",active==null?environmentView():view(active,true));
        result.put("draft",draft==null?initialDraft(active):view(draft,false));
        return result;
    }
    @Transactional(readOnly=true)
    public AssistantModelSettings runtimeSettings(){
        return repository.findById("ACTIVE").map(row->settings(row,row.isEnabled())).orElseGet(()->AssistantModelSettings.environment(properties));
    }
    @Transactional
    public Map<String,Object> saveDraft(Update request,Long operator){
        AssistantModelConfig row=repository.lockSlot("DRAFT").orElse(null);
        requireRevision(row,request.expectedRevision());
        String endpoint=clean(request.endpoint(),500),model=clean(request.model(),160),provider=clean(request.providerName(),80);
        if(!endpoint.isBlank()&&!ModelEndpointPolicy.validSyntax(endpoint))
            throw invalid("请填写公网HTTPS完整接口地址，仅支持443端口，不能包含账户、查询参数或片段");
        if(model.chars().anyMatch(Character::isISOControl))throw invalid("模型ID包含非法控制字符");
        String key=request.apiKey()==null?"":request.apiKey().trim();
        if(key.length()>8192||key.chars().anyMatch(Character::isWhitespace))throw invalid("API密钥须为不含空白或换行的原始密钥");
        if(row==null){
            row=new AssistantModelConfig();row.setSlot("DRAFT");
            var active=repository.findById("ACTIVE").orElse(null);
            row.setEncryptedApiKey(active==null?cipher.encrypt(properties.getAssistantApiKey()):active.getEncryptedApiKey());
        }
        if(!key.isBlank())row.setEncryptedApiKey(cipher.encrypt(key));
        row.setProviderName(provider);row.setEndpoint(endpoint);row.setModel(model);row.setJsonMode(request.jsonMode());
        row.setEnabled(false);row.setRevision(UUID.randomUUID().toString());row.setUpdatedAt(clock.now());row.setUpdatedBy(operator);
        row.setTestedRevision(null);row.setTestAttempt(null);row.setTestedAt(null);row.setTestStatus(null);row.setTestMessage(null);row.setTestLatencyMs(null);
        repository.saveAndFlush(row);
        return view(row,false);
    }
    @Transactional
    public TestTicket beginTest(String revision){
        var row=repository.lockSlot("DRAFT").orElseThrow(()->invalid("请先保存模型配置草稿"));
        requireRevision(row,revision);
        var candidate=settings(row);
        if(!candidate.complete())throw invalid("接口地址、模型ID或API密钥尚未配置完整，请先保存");
        row.setTestAttempt(UUID.randomUUID().toString());row.setTestedRevision(null);row.setTestedAt(null);
        row.setTestStatus("TESTING");row.setTestMessage("正在发起真实模型连通测试");row.setTestLatencyMs(null);
        repository.saveAndFlush(row);
        return new TestTicket(row.getRevision(),row.getTestAttempt(),candidate);
    }
    @Transactional
    public Map<String,Object> finishTest(TestTicket ticket,GroundedModelClient.ProbeResult result){
        var row=repository.lockSlot("DRAFT").orElseThrow(()->invalid("配置已变化，请重新读取"));
        if(!Objects.equals(row.getRevision(),ticket.revision())||!Objects.equals(row.getTestAttempt(),ticket.attempt()))
            throw invalid("配置或测试批次已变化，旧测试结果未应用，请重新读取");
        row.setTestedRevision(row.getRevision());row.setTestedAt(clock.now());row.setTestStatus(result.success()?"PASSED":"FAILED");
        row.setTestMessage(result.message());row.setTestLatencyMs(result.durationMs());repository.saveAndFlush(row);
        Map<String,Object> response=new LinkedHashMap<>();response.put("success",result.success());response.put("code",result.code());
        response.put("message",result.message());response.put("durationMs",result.durationMs());response.put("draft",view(row,false));
        return response;
    }
    @Transactional
    public Map<String,Object> activate(String revision,Long operator){
        var draft=repository.lockSlot("DRAFT").orElseThrow(()->invalid("请先保存并测试草稿"));requireRevision(draft,revision);
        if(!canActivate(draft))throw invalid("请先对当前草稿完成真实连通测试，并在通过后30分钟内启用");
        if(!settings(draft).complete())throw invalid("模型配置不完整或密钥不可用");
        var active=repository.lockSlot("ACTIVE").orElseGet(AssistantModelConfig::new);active.setSlot("ACTIVE");copy(draft,active);
        active.setEnabled(true);active.setUpdatedAt(clock.now());active.setUpdatedBy(operator);repository.saveAndFlush(active);
        return view(active,true);
    }
    @Transactional
    public Map<String,Object> disable(String expectedRevision,Long operator){
        var active=repository.lockSlot("ACTIVE").orElse(null);
        if(active==null){
            if(!Objects.equals(expectedRevision,"ENVIRONMENT"))throw invalid("当前启用配置已变化，请重新读取");
            active=new AssistantModelConfig();active.setSlot("ACTIVE");active.setProviderName("服务器配置");
            active.setEndpoint(properties.getAssistantEndpoint());active.setModel(properties.getAssistantModel());
            // 停用必须在主密钥丢失或不可写时仍能完成；服务器原始配置不变，恢复使用需显式保存并测试草稿。
            active.setEncryptedApiKey(null);active.setRevision(UUID.randomUUID().toString());
        }else requireRevision(active,expectedRevision);
        active.setEnabled(false);active.setRevision(UUID.randomUUID().toString());active.setUpdatedBy(operator);active.setUpdatedAt(clock.now());
        repository.saveAndFlush(active);return view(active,true);
    }
    private boolean canActivate(AssistantModelConfig row){return activationRemainingMs(row)>0;}
    private long activationRemainingMs(AssistantModelConfig row){
        LocalDateTime at=row.getTestedAt(),now=clock.now();
        if(!"PASSED".equals(row.getTestStatus())||!Objects.equals(row.getTestedRevision(),row.getRevision())||at==null||at.isAfter(now))return 0;
        return Math.max(0,Duration.between(now,at.plusMinutes(30)).toMillis());
    }
    private AssistantModelSettings settings(AssistantModelConfig row){return settings(row,true);}
    private AssistantModelSettings settings(AssistantModelConfig row,boolean decrypt){
        // 已停用模型无须读取主密钥，密文仍留在数据库，供管理员恢复后重新测试。
        return new AssistantModelSettings(row.getProviderName(),row.getEndpoint(),row.getModel(),decrypt?cipher.decrypt(row.getEncryptedApiKey()):"",
            row.isJsonMode(),row.isEnabled(),row.getRevision(),decrypt&&"PASSED".equals(row.getTestStatus())&&Objects.equals(row.getTestedRevision(),row.getRevision()));
    }
    private Map<String,Object> view(AssistantModelConfig row,boolean active){
        Map<String,Object> v=new LinkedHashMap<>();v.put("revision",row.getRevision());v.put("providerName",row.getProviderName());v.put("endpoint",row.getEndpoint());
        v.put("model",row.getModel());v.put("keyPresent",row.getEncryptedApiKey()!=null&&!row.getEncryptedApiKey().isBlank());v.put("jsonMode",row.isJsonMode());
        v.put("enabled",active&&row.isEnabled());v.put("source","ADMIN");v.put("saved",true);v.put("updatedAt",row.getUpdatedAt());
        v.put("testStatus",row.getTestStatus());v.put("testMessage",row.getTestMessage());v.put("testedAt",row.getTestedAt());v.put("testLatencyMs",row.getTestLatencyMs());
        v.put("canActivate",!active&&canActivate(row));v.put("activationRemainingMs",active?0:activationRemainingMs(row));return v;
    }
    private Map<String,Object> environmentView(){
        Map<String,Object> v=new LinkedHashMap<>();v.put("revision","ENVIRONMENT");v.put("providerName","服务器配置");v.put("endpoint",properties.getAssistantEndpoint());
        v.put("model",properties.getAssistantModel());v.put("keyPresent",!properties.getAssistantApiKey().isBlank());v.put("jsonMode",true);
        v.put("enabled",properties.isAssistantEnabled());v.put("source","ENVIRONMENT");v.put("saved",false);v.put("canActivate",false);v.put("activationRemainingMs",0);
        return v;
    }
    private Map<String,Object> initialDraft(AssistantModelConfig active){
        var v=active==null?environmentView():view(active,false);v.put("revision",null);v.put("saved",false);v.put("enabled",false);v.put("canActivate",false);
        v.put("testStatus",null);v.put("testMessage",null);v.put("testedAt",null);v.put("activationRemainingMs",0);return v;
    }
    private static void copy(AssistantModelConfig from,AssistantModelConfig to){
        to.setRevision(from.getRevision());to.setProviderName(from.getProviderName());to.setEndpoint(from.getEndpoint());to.setModel(from.getModel());
        to.setEncryptedApiKey(from.getEncryptedApiKey());to.setJsonMode(from.isJsonMode());to.setTestedRevision(from.getTestedRevision());
        to.setTestedAt(from.getTestedAt());to.setTestStatus(from.getTestStatus());to.setTestMessage(from.getTestMessage());to.setTestLatencyMs(from.getTestLatencyMs());
    }
    private static void requireRevision(AssistantModelConfig row,String expected){
        if(!Objects.equals(row==null?null:row.getRevision(),expected))throw invalid("配置已被修改，请重新读取后操作");
    }
    private static String clean(String value,int max){
        String result=value==null?"":value.trim();if(result.length()>max)throw invalid("配置字段长度超过限制");return result;
    }
    private static BusinessException invalid(String text){return new BusinessException(ErrorCode.INVALID_OPERATION,text);}
}
