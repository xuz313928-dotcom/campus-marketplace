import verification from '../../backend/src/main/resources/models/scenario-verification.json' with {type:'json'};
import bundle from '../../backend/src/main/resources/models/reputation-feedback-v1.json' with {type:'json'};

// Rejected research artifact: deliberately no scoring or activation endpoint.
export function feedbackResearchStatus(){
 return structuredClone({...bundle.summary,enabled:false});
}

export function scenarioVerificationStatus(){return structuredClone(verification);}
