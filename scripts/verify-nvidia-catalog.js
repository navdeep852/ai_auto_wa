const https = require('https');

async function checkNvidiaModels() {
  console.log('Fetching active NVIDIA NIM model catalog from https://integrate.api.nvidia.com/v1/models...\n');

  const apiKey = process.env.NVIDIA_API_KEY || 'nvapi-test-key-placeholder';

  const options = {
    hostname: 'integrate.api.nvidia.com',
    port: 443,
    path: '/v1/models',
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Accept': 'application/json'
    }
  };

  const req = https.request(options, (res) => {
    let data = '';
    res.on('data', (chunk) => { data += chunk; });
    res.on('end', () => {
      console.log(`HTTP Status Code: ${res.statusCode}`);
      try {
        const parsed = JSON.parse(data);
        if (parsed.data && Array.isArray(parsed.data)) {
          console.log(`\nFound ${parsed.data.length} models in NVIDIA NIM catalog!`);
          const modelIds = parsed.data.map(m => m.id).sort();
          
          console.log('\n--- SAMPLE NVIDIA NIM MODEL STRINGS ---');
          const nemotronModels = modelIds.filter(id => id.includes('nemotron') || id.includes('llama') || id.includes('hindi') || id.includes('minitron'));
          console.log(nemotronModels.slice(0, 25).join('\n'));

          // Check target models
          console.log('\n--- VERIFICATION TARGETS ---');
          const targets = [
            'nvidia/nemotron-3.5-lightning',
            'nvidia/nemotron-4-mini-hindi-4b-instruct',
            'meta/llama-3.1-8b-instruct',
            'meta/llama-3.1-70b-instruct',
            'nvidia/llama-3.1-nemotron-70b-instruct',
            'nvidia/nemotron-3-super-120b-a12b'
          ];

          targets.forEach(t => {
            const match = modelIds.find(m => m.toLowerCase() === t.toLowerCase());
            console.log(`Model "${t}": ${match ? '✅ LIVE & AVAILABLE' : '❌ NOT MATCHED EXACTLY IN CATALOG'}`);
          });

        } else {
          console.log('Response payload:', JSON.stringify(parsed, null, 2));
        }
      } catch (e) {
        console.log('Raw output:', data.substring(0, 1000));
      }
    });
  });

  req.on('error', (err) => {
    console.error('Request error:', err.message);
  });

  req.end();
}

checkNvidiaModels();
