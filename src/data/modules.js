/*
  All learning content: modules, key terms, story steps and quizzes. The UI and
  the AI coach are rendered from this list, so content changes only go here.

  Module fields:
    id              unique id without spaces, e.g. "loans"
    title           shown on the module tab
    welcomeMessage  the coach's first chat message
    storyTitle      big title above the story, e.g. "The phone offer"
    art             picture next to the title, also sets the color of the bill
                    activities: "phone" (green) or "card" (blue). Optional
    opening         optional first scene, see below
    keyTerms        the concepts to master; shown as badges and highlighted
                    wherever they appear in the dialogue
    steps           the story, shown one step at a time

  Step types:
    { type: "dialogue", speaker: "Alex", text: "..." }
    { type: "quiz", relatedTerm: "APR", question: "...",
      options: [{ id: "A", text: "..." }, ...], correctOptionId: "B" }

  relatedTerm must be one of keyTerms. Alex, Sam and Bo have drawn avatars,
  other speakers get a letter avatar.

  opening: while the learner is on the first step, a small receipt ("slip")
  is shown under the title, and "line" is shown instead of the first step's
  text. Key terms in the line can be clicked too. The coach and the "Story so
  far" list still use the real text of step 1.
    opening: {
      label: "Phone offer",
      slip: [{ label: "Phone price", value: "$1,200" }, ...],
      line: "With 0% Nominal Interest, I'll just pay the sticker price. Right?",
    }

  Bill activities: a dialogue step can have an "activity", a bill or document
  the learner can play with while reading that step. Using it adds a question
  from the coach to the chat (made in the app, no AI call) and is saved in the
  exported log. Every activity has title (the task), paper (name on the
  document) and tag (small stamp in its corner), plus the fields of its type.
  action is a short id for the log, evidence is what the learner found, and
  question is what the coach asks about it.
    flip        a card with two sides
                faces: [{ label, amount, note, button, action, evidence, question }, x2]
    lines       lines on a bill that can be tapped
                rows: [{ label, amount, note, action, evidence, question }, ...]
                total: { label, amount } (optional, shown under the lines)
    compare     two amounts side by side, same rows as "lines"
    allocation  how one payment is split, same rows as "lines"
                headline: the payment shown above the rows, e.g. "$60 payment"
    range       a slider
                slider: { label, min, max, step, start, format: "money" | "months" }
                figures: { name: number }, each one is the slider value times
                  that number, shown in dollars
                amounts: [{ label, amount }], shown under the slider
                action, evidence, question, questionAtZero (when the slider is at 0)
                In amounts, evidence and the questions, {value} is the slider
                value as shown (e.g. "$2,000" or "3 months"), {n} is the plain
                number and {name} is one of the figures.

  Each key term follows the same pattern: Sam explains it with the story's
  numbers, Alex asks a follow-up or states a common misconception, Sam clears
  it up, and then comes a quiz on it. Two quizzes are never placed in a row,
  and the correct option varies between A, B and C.
*/

export const MODULES = [
  // Module 1
  {
    id: "loans",
    title: "Loans & Installments",
    welcomeMessage: "What would you like to check before Alex signs this phone deal?",
    storyTitle: "The phone offer",
    art: "phone",
    opening: {
      label: "Phone offer",
      slip: [
        { label: "Phone price", value: "$1,200" },
        { label: "Monthly payments", value: "24 × $50" },
      ],
      line: "With 0% Nominal Interest, I’ll just pay the sticker price. Right?",
    },
    keyTerms: ["Nominal Interest", "Effective Interest", "Admin Fee", "Amortization"],
    steps: [
      {
        type: "dialogue",
        speaker: "Alex",
        text: "Look! This new phone is $1,200, and the store lets me pay it in 24 monthly installments of $50 with 0% Nominal Interest. That's basically free money!",
      },

      // --- Nominal Interest ---
      {
        type: "dialogue",
        speaker: "Sam",
        text: "Nice find! Nominal Interest is the official interest rate written on the deal. Here it's 0%, so the store charges no interest on the $1,200 itself.",
        activity: {
          type: "flip",
          title: "Turn over the offer",
          paper: "Phone financing offer",
          tag: "24 months",
          faces: [
            {
              label: "Advertised rate",
              amount: "0%",
              note: "Nominal interest",
              button: "Flip to the terms",
              action: "inspect-advertised-rate",
              evidence: "The offer advertises 0% nominal interest.",
              question: "Which part of the price does that 0% describe?",
            },
            {
              label: "Interest on the phone",
              amount: "$0",
              note: "Fees are listed separately.",
              button: "Flip to the offer",
              action: "flip-offer-to-terms",
              evidence: "The terms show $0 interest on the phone. Fees are separate.",
              question: "What would you check before calling this deal free?",
            },
          ],
        },
      },
      {
        type: "dialogue",
        speaker: "Alex",
        text: "So 0% means I'll pay exactly $1,200 in total, no matter what, right?",
      },
      {
        type: "dialogue",
        speaker: "Sam",
        text: "Not necessarily! The nominal rate only covers interest. It says nothing about fees or other charges that can be added on top.",
        activity: {
          type: "lines",
          title: "Inspect the fine print",
          paper: "Offer terms",
          tag: "Phone plan",
          rows: [
            {
              label: "Nominal interest",
              amount: "0%",
              note: "The rate applies to the money borrowed.",
              action: "inspect-interest-condition",
              evidence: "The stated interest rate is 0%.",
              question: "What else would you need to know to calculate the full price?",
            },
            {
              label: "Service charges",
              amount: "See bill",
              note: "The offer leaves the fee amount to the bill.",
              action: "inspect-service-clause",
              evidence: "The offer refers to service charges without listing an amount.",
              question: "What could a 0% offer still charge Alex for?",
            },
          ],
        },
      },
      {
        type: "quiz",
        relatedTerm: "Nominal Interest",
        question: "What does \"0% Nominal Interest\" actually tell Alex?",
        options: [
          { id: "A", text: "That the loan's stated interest rate is 0%, before any fees are counted." },
          { id: "B", text: "That Alex will pay exactly $1,200 in total, no matter what." },
          { id: "C", text: "That the store pays all the costs of the installment plan." },
        ],
        correctOptionId: "A",
      },

      // --- Admin Fee ---
      {
        type: "dialogue",
        speaker: "Sam",
        text: "And here's one of those charges in the fine print: an Admin Fee of $5 on every monthly payment, for running the installment plan.",
        activity: {
          type: "lines",
          title: "Tap a line on the bill",
          paper: "Monthly phone bill",
          tag: "Month 01",
          rows: [
            {
              label: "Phone installment",
              amount: "$50",
              note: "Applied to the phone balance.",
              action: "inspect-phone-installment",
              evidence: "$50 of the $55 payment goes toward the phone.",
              question: "Which part of the bill still needs explaining?",
            },
            {
              label: "Admin fee",
              amount: "$5",
              note: "A fee for running the plan.",
              action: "inspect-admin-fee",
              evidence: "The bill lists a $5 admin fee beside the $50 installment.",
              question: "Does this $5 reduce what Alex owes on the phone? What tells you?",
            },
          ],
          total: { label: "Total due", amount: "$55" },
        },
      },
      {
        type: "dialogue",
        speaker: "Alex",
        text: "Okay, but that $5 still helps pay off my phone, doesn't it?",
      },
      {
        type: "dialogue",
        speaker: "Sam",
        text: "No, that's the catch. Your $50 pays off the phone, but the $5 goes straight to the store. It never makes your debt smaller.",
      },
      {
        type: "quiz",
        relatedTerm: "Admin Fee",
        question: "What happens to the $5 Admin Fee that Alex pays each month?",
        options: [
          { id: "A", text: "It pays off part of the $1,200 debt, just like the $50." },
          { id: "B", text: "It is refunded once the last installment has been paid." },
          { id: "C", text: "It is an extra cost on top of the $50 and does not reduce the debt." },
        ],
        correctOptionId: "C",
      },

      // --- Effective Interest ---
      {
        type: "dialogue",
        speaker: "Sam",
        text: "That's why it's smart to look at the Effective Interest: the real yearly cost of borrowing once all fees are included, not just the headline rate.",
      },
      {
        type: "dialogue",
        speaker: "Alex",
        text: "But if the Nominal Interest is 0%, the Effective Interest must be 0% too, right?",
      },
      {
        type: "dialogue",
        speaker: "Sam",
        text: "Let's check. You pay $55 every month for 24 months. Compare that total with the $1,200 price tag: the gap is the cost of borrowing, which works out to roughly 9–10% Effective Interest per year.",
        activity: {
          type: "compare",
          title: "Compare the two price tags",
          paper: "Cost comparison",
          tag: "Same phone",
          rows: [
            {
              label: "Shelf price",
              amount: "$1,200",
              note: "Pay once",
              action: "inspect-shelf-price",
              evidence: "The shelf price is $1,200 paid once.",
              question: "What would you put beside this price for a fair comparison?",
            },
            {
              label: "Full plan",
              amount: "$1,320",
              note: "24 payments × $55",
              action: "total-all-payments",
              evidence: "The plan costs $1,320 over 24 months, compared with $1,200 upfront.",
              question: "Where does the extra $120 come from if the stated interest rate is 0%?",
            },
          ],
        },
      },
      {
        type: "quiz",
        relatedTerm: "Effective Interest",
        question: "Why will Alex end up paying more than $1,200 despite 0% nominal interest?",
        options: [
          { id: "A", text: "Because 0% interest doubles in the second year." },
          {
            id: "B",
            text: "Because monthly admin fees are included in the Effective Interest and raise the total cost.",
          },
          { id: "C", text: "Because amortization is always higher than the purchase price." },
        ],
        correctOptionId: "B",
      },

      // --- Amortization ---
      {
        type: "dialogue",
        speaker: "Sam",
        text: "One last word in the contract: Amortization. That's the part of each payment that actually pays down what you owe. For you, it's $50 a month.",
      },
      {
        type: "dialogue",
        speaker: "Alex",
        text: "So all $55 I pay each month counts as amortization?",
      },
      {
        type: "dialogue",
        speaker: "Sam",
        text: "Only the $50. The $5 fee is a cost, not repayment. So if you want to know how much of the debt is gone, count only the amortization part.",
        activity: {
          type: "range",
          title: "Slide through the payment plan",
          paper: "Repayment record",
          tag: "24 months",
          slider: { label: "Payments made", min: 0, max: 24, step: 1, start: 1, format: "months" },
          figures: { repaid: 50, fees: 5, paid: 55 },
          amounts: [
            { label: "Phone repaid", amount: "{repaid}" },
            { label: "Fees paid", amount: "{fees}" },
          ],
          action: "trace-amortization",
          evidence: "After {value} of payments, {repaid} has paid down the phone and {fees} has gone to fees.",
          question: "Of the {paid} Alex paid over {value}, which amount reduced the debt? What happened to the rest?",
          questionAtZero: "Before the first payment, how much of the phone price has Alex actually repaid?",
        },
      },
      {
        type: "quiz",
        relatedTerm: "Amortization",
        question: "After 12 monthly payments, how much of the original $1,200 has Alex actually paid off?",
        options: [
          { id: "A", text: "$600, because only the $50 amortization part reduces the debt." },
          { id: "B", text: "$660, because Alex has paid 12 × $55." },
          { id: "C", text: "$1,200, because half of the term means the phone is paid off." },
        ],
        correctOptionId: "A",
      },

      {
        type: "dialogue",
        speaker: "Alex",
        text: "Got it. Next time I'll compare the total cost and the Effective Interest, not just the shiny 0% headline.",
      },
    ],
  },

  // Module 2
  {
    id: "credit-cards",
    title: "Credit Cards & Debt",
    welcomeMessage: "What would you check to find out how much interest Alex might owe? Tell me your idea, or select Continue to inspect the card statement.",
    storyTitle: "Alex’s first card",
    art: "card",
    opening: {
      label: "Laptop purchase",
      slip: [
        { label: "Laptop price", value: "$2,000" },
        { label: "Paid with", value: "Credit card" },
      ],
      line: "If I only pay back part of the $2,000, what will the rest cost me?",
    },
    keyTerms: ["APR", "Grace Period", "Minimum Payment", "Revolving Debt"],
    steps: [
      {
        type: "dialogue",
        speaker: "Alex",
        text: "I bought a $2,000 laptop on my first credit card. If I only pay back part of it, what will the rest cost me?",
      },

      // --- APR ---
      {
        type: "dialogue",
        speaker: "Sam",
        text: "Careful! Your card has a 24% APR. That's the yearly interest rate the bank charges on any balance you don't pay off.",
        activity: {
          type: "flip",
          title: "Turn over the statement",
          paper: "Card statement",
          tag: "Alex’s account",
          faces: [
            {
              label: "Laptop purchase",
              amount: "$2,000",
              note: "Paid by credit card",
              button: "Flip to the rates",
              action: "inspect-card-purchase",
              evidence: "Alex put a $2,000 laptop on the card.",
              question: "What would you want to know before carrying that balance?",
            },
            {
              label: "Annual percentage rate",
              amount: "24%",
              note: "APR on unpaid balances",
              button: "Flip to the purchase",
              action: "flip-to-apr",
              evidence: "The statement lists 24% APR on unpaid balances.",
              question: "Does an annual rate tell you how often interest can build up?",
            },
          ],
        },
      },
      {
        type: "dialogue",
        speaker: "Alex",
        text: "24% a year? Then I'll just pay a bit of interest once, at the end of the year.",
      },
      {
        type: "dialogue",
        speaker: "Sam",
        text: "It doesn't wait a year. A 24% APR works out to about 2% every month, charged on whatever is still unpaid. On $2,000, that's around $40 in the first month.",
        activity: {
          type: "range",
          title: "Change the unpaid balance",
          paper: "One-month interest estimate",
          tag: "24% APR",
          slider: { label: "Unpaid balance", min: 0, max: 2000, step: 100, start: 2000, format: "money" },
          figures: { interest: 0.02 },
          amounts: [
            { label: "Monthly rate", amount: "≈ 2%" },
            { label: "Interest this month", amount: "≈ {interest}" },
          ],
          action: "change-unpaid-balance",
          evidence: "At about 2% for one month, {value} unpaid accrues about {interest} in interest.",
          question: "You left {value} unpaid. How would you use the annual rate to check this month’s estimate?",
          questionAtZero: "With a $0 unpaid balance, what amount could the card charge its 24% rate on?",
        },
      },
      {
        type: "quiz",
        relatedTerm: "APR",
        question: "Alex's card has a 24% APR. What does that mean for Alex's $2,000 balance?",
        options: [
          { id: "A", text: "A one-time charge of 24% is added when the laptop is bought." },
          { id: "B", text: "Alex only pays 24% interest if a payment is late." },
          { id: "C", text: "Interest of roughly 2% per month is charged on whatever balance is left unpaid." },
        ],
        correctOptionId: "C",
      },

      // --- Minimum Payment ---
      {
        type: "dialogue",
        speaker: "Sam",
        text: "Now look at your bill. The Minimum Payment is $60: the smallest amount you must pay each month to avoid late fees.",
      },
      {
        type: "dialogue",
        speaker: "Alex",
        text: "Great, so if I pay $60, my debt goes down by $60 every month!",
      },
      {
        type: "dialogue",
        speaker: "Sam",
        text: "Not quite. The interest is taken first. Remember the roughly $40 in interest? Only what's left of your $60 actually reduces the debt.",
        activity: {
          type: "allocation",
          title: "Follow the minimum payment",
          paper: "Payment breakdown",
          tag: "Month 01",
          headline: "$60 payment",
          rows: [
            {
              label: "Interest",
              amount: "≈ $40",
              note: "Covers this month’s interest.",
              action: "trace-interest-portion",
              evidence: "About $40 of a $60 minimum payment covers interest.",
              question: "How much is left to reduce the balance?",
            },
            {
              label: "Debt reduction",
              amount: "≈ $20",
              note: "Reduces the amount owed.",
              action: "trace-principal-portion",
              evidence: "About $20 of the $60 payment reduces the $2,000 debt.",
              question: "Why does the balance fall by less than Alex paid?",
            },
          ],
        },
      },
      {
        type: "quiz",
        relatedTerm: "Minimum Payment",
        question: "If Alex pays only the $60 minimum this month, roughly how much of the $2,000 debt actually disappears?",
        options: [
          { id: "A", text: "About $20, because roughly $40 of the payment covers interest first." },
          { id: "B", text: "All $60, because every payment goes straight to the debt." },
          { id: "C", text: "Nothing, because the minimum payment only covers fees." },
        ],
        correctOptionId: "A",
      },

      // --- Grace Period ---
      {
        type: "dialogue",
        speaker: "Sam",
        text: "Paying only the minimum costs you something else, too: your Grace Period. That's the time when new purchases don't collect any interest.",
      },
      {
        type: "dialogue",
        speaker: "Alex",
        text: "So as long as I pay the minimum on time, I keep my grace period, right?",
      },
      {
        type: "dialogue",
        speaker: "Sam",
        text: "No. The Grace Period only applies when you pay the full statement balance by the due date. Pay just the minimum, and it's gone.",
        activity: {
          type: "compare",
          title: "Try a payment by the due date",
          paper: "Payment due",
          tag: "This example card",
          rows: [
            {
              label: "Pay the minimum",
              amount: "$60",
              note: "A balance carries over.",
              action: "pay-minimum-by-due-date",
              evidence: "Paying $60 on time leaves part of the bill unpaid.",
              question: "What happens to the grace period on new purchases in this scenario?",
            },
            {
              label: "Pay in full",
              amount: "$2,000",
              note: "The statement is cleared.",
              action: "pay-statement-in-full",
              evidence: "Paying the full $2,000 statement by its due date clears the balance.",
              question: "Which two conditions protect new purchases in this example?",
            },
          ],
        },
      },
      {
        type: "quiz",
        relatedTerm: "Grace Period",
        question: "When does a Grace Period protect Alex from paying interest on new purchases?",
        options: [
          { id: "A", text: "Always, as long as Alex makes at least the minimum payment." },
          { id: "B", text: "Only when Alex pays the full statement balance by the due date." },
          { id: "C", text: "Only during the first month after getting the card." },
        ],
        correctOptionId: "B",
      },

      // --- Revolving Debt ---
      {
        type: "dialogue",
        speaker: "Sam",
        text: "When you carry a balance into the next month, it becomes Revolving Debt: debt that rolls over from month to month and keeps collecting interest.",
      },
      {
        type: "dialogue",
        speaker: "Alex",
        text: "But only the old balance grows, right? New things I buy should still be fine.",
      },
      {
        type: "dialogue",
        speaker: "Sam",
        text: "Unfortunately not. With revolving debt and no grace period, new purchases start collecting interest right away, on top of the old balance.",
        activity: {
          type: "lines",
          title: "Inspect next month’s balance",
          paper: "Next statement",
          tag: "No grace period",
          rows: [
            {
              label: "Carried balance",
              amount: "$1,980",
              note: "Rolled over from last month.",
              action: "inspect-carried-balance",
              evidence: "$1,980 rolled into the next month.",
              question: "What happens to this unpaid amount over time?",
            },
            {
              label: "New groceries",
              amount: "$100",
              note: "New spending on the same card.",
              action: "inspect-new-groceries",
              evidence: "A new $100 grocery purchase was added while Alex was carrying a balance.",
              question: "Why might the groceries start earning interest right away?",
            },
          ],
        },
      },
      {
        type: "quiz",
        relatedTerm: "Revolving Debt",
        question: "Alex carries $1,980 into next month and buys $100 of groceries with the card. What happens to the groceries?",
        options: [
          { id: "A", text: "They are interest-free until the next statement, thanks to the grace period." },
          { id: "B", text: "Only the groceries collect interest; the old balance stops growing." },
          {
            id: "C",
            text: "They start collecting interest immediately, because Alex is carrying revolving debt.",
          },
        ],
        correctOptionId: "C",
      },

      {
        type: "dialogue",
        speaker: "Sam",
        text: "To put it in numbers: paying only $60 a month, you'd need about 4.5 years and roughly $1,300 in interest to clear the $2,000.",
      },
      {
        type: "dialogue",
        speaker: "Alex",
        text: "So the Minimum Payment keeps the bank happy, not me. I'll pay more than the minimum and aim to clear the full balance to get my Grace Period back.",
      },
    ],
  },
];
