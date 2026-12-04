package com.campus.marketplace.common.dto.request;
import jakarta.validation.Validation;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.util.List;
import static org.assertj.core.api.Assertions.assertThat;
class CreateGoodsValidationTest {
 @Test void onlySupportedVirtualDeliveryModesAreAccepted(){
  try(var factory=Validation.buildDefaultValidatorFactory()){
   var validator=factory.getValidator();
   for(String mode:List.of("SERVICE","DIGITAL_FILE","ACCOUNT_ITEM"))assertThat(validator.validate(request(mode))).isEmpty();
   assertThat(validator.validate(request("UNKNOWN"))).anyMatch(v->v.getPropertyPath().toString().equals("virtualDeliveryMode"));
  }
 }
 private CreateGoodsRequest request(String mode){return new CreateGoodsRequest("隔离虚拟商品", "此说明仅用于验证输入参数的自动化测试",new BigDecimal("1.00"),1L,List.of("/static/test.svg"),List.of(),"VIRTUAL","VIRTUAL",mode);}
}
