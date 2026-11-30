package com.campus.marketplace.controller;
import com.campus.marketplace.common.dto.request.RegisterRequest;
import com.campus.marketplace.common.exception.BusinessException;
import com.campus.marketplace.repository.UserRepository;
import com.campus.marketplace.service.AuthService;
import com.campus.marketplace.service.CaptchaService;
import jakarta.validation.Validation;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
class AuthEmailContractTest {
 private AuthController controller(AuthService service,CaptchaService captcha,boolean enabled){
  var value=new AuthController(service,mock(UserRepository.class),captcha);
  ReflectionTestUtils.setField(value,"mailHost",enabled?"smtp.example.test":"");
  ReflectionTestUtils.setField(value,"mailUsername",enabled?"sender@example.test":"");
  ReflectionTestUtils.setField(value,"mailPassword",enabled?"isolated-test-only":"");return value;
 }
 @Test void ordinaryEmailsAreValidWithoutRemovingUsernameOrPasswordRules(){
  try(var factory=Validation.buildDefaultValidatorFactory()){
   var v=factory.getValidator();for(var email:new String[]{"reader@gmail.com","reader@qq.com","reader@163.com","reader@campus.edu.cn"})assertThat(v.validate(new RegisterRequest("reader","ExamplePass123",email))).isEmpty();
   assertThat(v.validate(new RegisterRequest("reader","ExamplePass123","invalid"))).isNotEmpty();
   assertThat(v.validate(new RegisterRequest("reader","weak","reader@gmail.com"))).isNotEmpty();
  }
 }
 @Test void capabilityReflectsActualMailConfiguration(){
  var c=controller(mock(AuthService.class),mock(CaptchaService.class),false);assertThat(c.capabilities().getData()).containsEntry("campusEmailOnly",false).containsEntry("emailCodeAvailable",false);
  c=controller(mock(AuthService.class),mock(CaptchaService.class),true);assertThat(c.capabilities().getData()).containsEntry("registrationEmailCodeRequired",true);
 }
 @Test void jsonEmailCodeRequestUsesProofAndDoesNotReportFailedMailAsSuccess(){
  var service=mock(AuthService.class);var proof=mock(CaptchaService.class);var c=controller(service,proof,true);
  assertThatThrownBy(()->c.sendRegisterEmailCode(null,new AuthController.EmailCodeInput("reader@gmail.com","invalid"))).isInstanceOf(BusinessException.class);verifyNoInteractions(service);
  when(proof.verifyCaptchaToken("verified-proof")).thenReturn(true);
  var response=c.sendRegisterEmailCode(null,new AuthController.EmailCodeInput(" Reader@Gmail.com ","verified-proof"));assertThat(response.getData()).containsEntry("accepted",true);verify(service).sendRegisterEmailCode("reader@gmail.com");
  doThrow(new IllegalStateException("SMTP unavailable")).when(service).sendRegisterEmailCode("fail@gmail.com");
  assertThatThrownBy(()->c.sendRegisterEmailCode(null,new AuthController.EmailCodeInput("fail@gmail.com","verified-proof"))).hasMessage("SMTP unavailable");
 }
}
