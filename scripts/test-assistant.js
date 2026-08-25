require('dotenv').config();
const leadAgent = require('../src/ai/leadAgent');
const stateMachine = require('../src/ai/conversationStateMachine');
const leadStore = require('../src/store/leadStore');

async function runTests() {
  console.log('====================================================');
  console.log('  BUG FIX 1 & 2 VERIFICATION SUITE');
  console.log('====================================================\n');

  let allPassed = true;
  const testPhone = '+919876500112';
  const testName = 'TestClient';

  // Reset state machine & session for clean test
  stateMachine.resetState(testPhone);
  leadStore.resetSession(testPhone);

  const steps = [
    {
      turn: 1,
      input: '3',
      description: 'Turn 1: "3" (Select Service 3)',
      expectedSubstrings: [
        'AI & WhatsApp Automation',
        'Custom AI Assistants & WhatsApp Business Automation bots',
        'Our team member will call you soon to discuss this further.'
      ]
    },
    {
      turn: 2,
      input: 'how much does it cost',
      description: 'Turn 2: "how much does it cost" (LOCKED Message with CORRECT Number & Ask)',
      expectedSubstrings: [
        'Thanks for sharing your query — I appreciate your interest, but this is something we can discuss better on a call.',
        '+91 9196030565',
        'https://grovyx.vercel.app/',
        'Could you please share your name and a good number to call you on? Our team will reach out shortly.'
      ]
    },
    {
      turn: 3,
      input: 'ok',
      description: 'Turn 3: "ok" (Simple Acknowledgement Before Giving Contact Info)',
      expectedSubstrings: [
        "Sure! Whenever you're ready, please share your name and number so our team can reach out."
      ],
      notExpectedSubstrings: [
        'Thanks for sharing your query',
        'Could you please share your name'
      ]
    },
    {
      turn: 4,
      input: 'Karan, 9876543210',
      description: 'Turn 4: "Karan, 9876543210" (Provide Name & Callback Number)',
      expectedSubstrings: [
        'Thanks Karan! Our team will call you soon.'
      ]
    },
    {
      turn: 5,
      input: 'ok',
      description: 'Turn 5: "ok" (Simple Acknowledgement AFTER Giving Contact Info)',
      expectedSubstrings: [
        'Great, thank you!'
      ],
      notExpectedSubstrings: [
        'share your name',
        'Whenever you\'re ready'
      ]
    }
  ];

  for (const t of steps) {
    console.log(`----------------------------------------------------`);
    console.log(`Step ${t.turn}: ${t.description}`);
    console.log(`----------------------------------------------------`);
    console.log(`[User]: "${t.input}"`);

    const reply = await leadAgent.processIncomingMessage(testPhone, t.input, testName);
    console.log(`[Assistant Reply]:\n"${reply}"\n`);

    for (const sub of t.expectedSubstrings) {
      if (!reply.includes(sub)) {
        allPassed = false;
        console.error(`❌ TEXT MISMATCH: Reply did not contain expected substring: "${sub}"`);
      } else {
        console.log(`✅ MATCHED EXPECTED TEXT: "${sub}"`);
      }
    }

    if (t.notExpectedSubstrings) {
      for (const notSub of t.notExpectedSubstrings) {
        if (reply.includes(notSub)) {
          allPassed = false;
          console.error(`❌ UNEXPECTED TEXT FOUND: Reply should NOT contain: "${notSub}"`);
        } else {
          console.log(`✅ CONFIRMED ABSENT: "${notSub}"`);
        }
      }
    }
  }

  // Step 6 Verification: Confirm lead record in leadStore captured Karan & 9876543210
  console.log('\n----------------------------------------------------');
  console.log('Step 6 Verification: Check Persisted Lead Record');
  console.log('----------------------------------------------------');
  const storedLead = leadStore.getLead(testPhone);
  console.log('Persisted Lead Record:', JSON.stringify(storedLead, null, 2));

  if (storedLead && storedLead.name === 'Karan' && storedLead.callbackPhone === '9876543210') {
    console.log('✅ PERSISTENCE VERIFICATION PASSED: Captured Name="Karan", CallbackPhone="9876543210"');
  } else {
    allPassed = false;
    console.error('❌ PERSISTENCE VERIFICATION FAILED: Lead record does not match captured contact info!');
  }

  console.log('\n====================================================');
  console.log('  TEST SUMMARY');
  console.log('====================================================');

  if (allPassed) {
    console.log('✅ ALL 5 VERIFICATION TURNS & PERSISTENCE PASSED 100% PERFECTLY!');
  } else {
    console.error('❌ TEST FAILED: One or more assertions failed.');
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
