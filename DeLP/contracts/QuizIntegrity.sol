// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IEnrollment {
    function studentStatus(address student, uint256 courseId) external view returns (uint256);
}

contract QuizIntegrity {
    IEnrollment public immutable courses;
    mapping(address => mapping(uint256 => mapping(bytes32 => bytes32))) public commitments;

    event AttemptRecorded(address indexed student, uint256 indexed courseId, bytes32 indexed attempt, bytes32 digest);

    constructor(address courseManagement) {
        courses = IEnrollment(courseManagement);
    }

    function record(uint256 courseId, bytes32 attempt, bytes32 digest) external {
        require(courses.studentStatus(msg.sender, courseId) == 1, "Not enrolled");
        require(attempt != 0 && digest != 0, "Empty proof");
        require(commitments[msg.sender][courseId][attempt] == 0, "Attempt already recorded");
        commitments[msg.sender][courseId][attempt] = digest;
        emit AttemptRecorded(msg.sender, courseId, attempt, digest);
    }
}
