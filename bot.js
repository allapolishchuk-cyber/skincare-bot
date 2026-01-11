const express = require('express');
const axios = require('axios');
const bodyParser = require('body-parser');
require('dotenv').config();

const app = express();
app.use(bodyParser.json());

// Store user sessions (use database in production)
const userSessions = {};

// Bot configuration
const INTRO_MESSAGE = `🌟 *Skincare Analysis Bot*

Get personalized skincare routine advice and see if your current routine works for you.

Answer five quick questions and upload your skincare products.

✨ Your analysis will be ready within 24 hours and reviewed manually by our team.

Let's start! 👇`;

const questions = [
  {
    id: 'age',
    question: '*Question 1 of 6*\n\nHow old are you?\n\n_Please type your age_',
    type: 'text'
  },
  {
    id: 'skin_type',
    question: '*Question 2 of 6*\n\nWhat is your skin type?\n\nReply with the number:\n1. Dry\n2. Oily\n3. Combo\n4. Normal\n5. Sensitive\n6. Unsure',
    type: 'options',
    options: ['Dry', 'Oily', 'Combo', 'Normal', 'Sensitive', 'Unsure']
  },
  {
    id: 'skin_concern',
    question: '*Question 3 of 6*\n\nWhat is your main skin concern?\n\nReply with the number:\n1. Acne\n2. Dryness\n3. Redness\n4. Aging\n5. Hyperpigmentation\n6. Dark under-eye spots\n7. Dullness\n8. Sensitivity\n9. Excess oily skin',
    type: 'options',
    options: ['Acne', 'Dryness', 'Redness', 'Aging', 'Hyperpigmentation', 'Dark under-eye spots', 'Dullness', 'Sensitivity', 'Excess oily skin']
  },
  {
    id: 'skin_goals',
    question: '*Question 4 of 6*\n\nWhat are your skin goals?\n\nReply with the number:\n1. Clear acne\n2. Anti-aging\n3. Even tone\n4. Hydration\n5. Calm skin\n6. Healthy glow\n7. Oil control',
    type: 'options',
    options: ['Clear acne', 'Anti-aging', 'Even tone', 'Hydration', 'Calm skin', 'Healthy glow', 'Oil control']
  },
  {
    id: 'budget',
    question: '*Question 5 of 6*\n\nWhat is your budget?\n\nReply with the number:\n1. Drugstore\n2. Mid-range\n3. Premium',
    type: 'options',
    options: ['Drugstore', 'Mid-range', 'Premium']
  },
  {
    id: 'photos',
    question: '*Question 6 of 6*\n\n📸 Please upload photos of your current skincare products\n\n_You can send multiple photos. Type "done" when finished._',
    type: 'photos'
  }
];

// Webhook verification (required by WhatsApp)
app.get('/webhook', (req, res) => {
  const verifyToken = process.env.VERIFY_TOKEN;
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === verifyToken) {
    console.log('✅ Webhook verified');
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

// Receive messages
app.post('/webhook', async (req, res) => {
  try {
    const body = req.body;

    if (body.object === 'whatsapp_business_account') {
      const changes = body.entry?.[0]?.changes?.[0];
      const value = changes?.value;
      const message = value?.messages?.[0];

      if (message) {
        const from = message.from;
        const messageType = message.type;

        // Initialize session or get existing
        if (!userSessions[from]) {
          userSessions[from] = {
            currentQuestion: -1,
            answers: {},
            photos: [],
            startedAt: new Date()
          };
          await sendMessage(from, INTRO_MESSAGE);
          setTimeout(() => {
            startQuestionnaire(from);
          }, 2000);
          return res.sendStatus(200);
        }

        const session = userSessions[from];

        // Handle text messages
        if (messageType === 'text') {
          const text = message.text.body.trim();
          await handleTextResponse(from, text, session);
        }

        // Handle image uploads
        if (messageType === 'image') {
          await handleImageUpload(from, message.image, session);
        }
      }
    }

    res.sendStatus(200);
  } catch (error) {
    console.error('❌ Webhook error:', error);
    res.sendStatus(500);
  }
});

async function startQuestionnaire(phoneNumber) {
  const session = userSessions[phoneNumber];
  session.currentQuestion = 0;
  await sendMessage(phoneNumber, questions[0].question);
}

async function handleTextResponse(phoneNumber, text, session) {
  const currentQ = questions[session.currentQuestion];

  if (!currentQ) return;

  // Special handling for photo question
  if (currentQ.id === 'photos') {
    if (text.toLowerCase() === 'done') {
      if (session.photos.length === 0) {
        await sendMessage(phoneNumber, '❌ Please upload at least one photo before typing "done".');
        return;
      }
      // Move to contact collection
      await sendMessage(phoneNumber, '📱 *Almost there!*\n\nPlease share your contact to receive your analysis.\n\n_Type your phone number or email_');
      session.currentQuestion = 'contact';
      return;
    } else {
      await sendMessage(phoneNumber, '📸 Please send your product photos, then type "done" when finished.');
      return;
    }
  }

  // Handle contact info
  if (session.currentQuestion === 'contact') {
    session.answers.contact = text;
    await finishQuestionnaire(phoneNumber, session);
    return;
  }

  // Validate and save answer
  let answer = text;

  if (currentQ.type === 'options') {
    const optionNumber = parseInt(text);
    if (optionNumber >= 1 && optionNumber <= currentQ.options.length) {
      answer = currentQ.options[optionNumber - 1];
    } else {
      await sendMessage(phoneNumber, `❌ Please reply with a number between 1 and ${currentQ.options.length}`);
      return;
    }
  }

  // Validate age
  if (currentQ.id === 'age') {
    const age = parseInt(text);
    if (isNaN(age) || age < 13 || age > 120) {
      await sendMessage(phoneNumber, '❌ Please enter a valid age (13-120)');
      return;
    }
    answer = age;
  }

  session.answers[currentQ.id] = answer;
  session.currentQuestion++;

  // Send next question
  if (session.currentQuestion < questions.length) {
    await sendMessage(phoneNumber, questions[session.currentQuestion].question);
  }
}

async function handleImageUpload(phoneNumber, image, session) {
  const currentQ = questions[session.currentQuestion];

  if (currentQ && currentQ.id === 'photos') {
    const imageId = image.id;
    
    try {
      // Get media URL
      const mediaResponse = await axios.get(
        `https://graph.facebook.com/v18.0/${imageId}`,
        {
          headers: { 'Authorization': `Bearer ${process.env.ACCESS_TOKEN}` }
        }
      );

      session.photos.push({
        id: imageId,
        url: mediaResponse.data.url,
        mime_type: image.mime_type,
        uploadedAt: new Date()
      });

      await sendMessage(phoneNumber, `✅ Photo ${session.photos.length} received!\n\nSend more photos or type "done" to continue.`);
    } catch (error) {
      console.error('Error handling image:', error);
      await sendMessage(phoneNumber, '❌ Error processing image. Please try again.');
    }
  } else {
    await sendMessage(phoneNumber, '❌ Please wait for the photo upload question.');
  }
}

async function finishQuestionnaire(phoneNumber, session) {
  await sendMessage(phoneNumber, '✅ *Thank you!*\n\nYour skincare analysis request has been submitted.\n\n🔬 Our team will review your information and products.\n\n⏰ You will receive your personalized analysis within 24 hours.\n\nStay beautiful! ✨');

  // Log the complete submission
  console.log('\n=== NEW SUBMISSION ===');
  console.log('Phone:', phoneNumber);
  console.log('Answers:', session.answers);
  console.log('Photos:', session.photos.length);
  console.log('Contact:', session.answers.contact);
  console.log('=====================\n');

  // TODO: Save to database here
  // TODO: Send notification to your team

  // Clean up session
  delete userSessions[phoneNumber];
}

async function sendMessage(phoneNumber, text) {
  try {
    await axios.post(
      `https://graph.facebook.com/v18.0/${process.env.PHONE_NUMBER_ID}/messages`,
      {
        messaging_product: 'whatsapp',
        to: phoneNumber,
        type: 'text',
        text: { body: text }
      },
      {
        headers: {
          'Authorization': `Bearer ${process.env.ACCESS_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );
  } catch (error) {
    console.error('❌ Error sending message:', error.response?.data || error.message);
  }
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ Skincare Bot is running on port ${PORT}`);
  console.log(`📱 Waiting for WhatsApp messages...`);
});
