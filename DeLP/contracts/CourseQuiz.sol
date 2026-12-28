// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

/**
 * @title CourseQuiz
 * @dev On-chain quiz storage and grading per course.
 */
contract CourseQuiz {
    struct Question {
        string prompt;
        string[4] options;
        uint8 correctOption;
    }

    struct Quiz {
        address creator;
        bool published;
        uint8 passPercentage;
        Question[] questions;
    }

    mapping(uint256 => Quiz) private quizzes;
    mapping(uint256 => mapping(address => uint8)) public bestScore;
    mapping(uint256 => mapping(address => bool)) public passedQuiz;

    event QuizPublished(uint256 indexed courseId, address indexed creator, uint256 questionCount);
    event QuizSubmitted(uint256 indexed courseId, address indexed student, uint8 score, bool passed);

    /**
     * @dev Publish or update a quiz for a course.
     */
    function publishQuiz(
        uint256 courseId,
        string[] calldata prompts,
        string[4][] calldata options,
        uint8[] calldata correctOptions,
        uint8 passPercentage
    ) external {
        require(prompts.length > 0, "Quiz must have at least 1 question");
        require(prompts.length == options.length && prompts.length == correctOptions.length, "Mismatched arrays");
        require(passPercentage > 0 && passPercentage <= 100, "Invalid pass percentage");

        Quiz storage q = quizzes[courseId];
        if (q.published) {
            require(q.creator == msg.sender, "Only quiz creator can update");
            delete q.questions;
        } else {
            q.creator = msg.sender;
            q.published = true;
        }
        q.passPercentage = passPercentage;

        for (uint256 i = 0; i < prompts.length; i++) {
            require(correctOptions[i] < 4, "Invalid correct option index");
            q.questions.push(Question({
                prompt: prompts[i],
                options: options[i],
                correctOption: correctOptions[i]
            }));
        }

        emit QuizPublished(courseId, msg.sender, prompts.length);
    }

    /**
     * @dev Submit answers for a course quiz and record best score on-chain.
     */
    function submitQuiz(uint256 courseId, uint8[] calldata answers) external returns (uint8 score, bool passed) {
        Quiz storage q = quizzes[courseId];
        require(q.published, "Quiz not published");
        require(answers.length == q.questions.length, "Answer count mismatch");

        uint256 correct = 0;
        for (uint256 i = 0; i < answers.length; i++) {
            if (answers[i] == q.questions[i].correctOption) {
                correct++;
            }
        }

        score = uint8((correct * 100) / q.questions.length);
        passed = score >= q.passPercentage;

        if (score > bestScore[courseId][msg.sender]) {
            bestScore[courseId][msg.sender] = score;
        }
        if (passed) {
            passedQuiz[courseId][msg.sender] = true;
        }

        emit QuizSubmitted(courseId, msg.sender, score, passed);
    }

    /**
     * @dev Get quiz metadata for a course.
     */
    function getQuizInfo(uint256 courseId) external view returns (address creator, bool published, uint8 passPercentage, uint256 questionCount) {
        Quiz storage q = quizzes[courseId];
        return (q.creator, q.published, q.passPercentage, q.questions.length);
    }

    /**
     * @dev Get a question's prompt and options (without exposing correctOption).
     */
    function getQuestion(uint256 courseId, uint256 index) external view returns (string memory prompt, string[4] memory options) {
        Quiz storage q = quizzes[courseId];
        require(index < q.questions.length, "Invalid question index");
        Question storage item = q.questions[index];
        return (item.prompt, item.options);
    }
}
